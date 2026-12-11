// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
	APPOINTEE,
	BETWEEN_STINTS,
	FIXTURE_PEOPLE,
	FIXTURE_SESSIONS,
	RESIGNED,
	SWITCHER,
	TWO_STINTS,
	WHIG,
	writeFixture,
} from '../test/term-fixture';
import { createTestDatabase, ITestDatabase } from '../test/test-database';

import { parseDay, sessionDates } from './congressional-calendar';
import {
	buildTermImportService,
	effectiveEnds,
	ITermImportResult,
	partySlugFor,
	planTerms,
	splitAtPartySwitches,
} from './term-import';

const day = (value: string) => parseDay(value);

describe('partySlugFor', () => {
	it('maps upstream names to the slugs ballots use', () => {
		expect(partySlugFor('Democrat')).toBe('D');
		expect(partySlugFor('Republican')).toBe('R');
		expect(partySlugFor('Independent')).toBe('I');
	});

	it('throws on an unmapped party', () => {
		expect(() => partySlugFor('Whig')).toThrow(/Unmapped party "Whig"/);
		expect(() => partySlugFor(undefined)).toThrow();
	});
});

describe('splitAtPartySwitches', () => {
	it('keeps a term with no switch whole', () => {
		const [term] = TWO_STINTS.terms;
		expect(splitAtPartySwitches(term, day('2013-01-02'))).toEqual([
			{ party: 'Democrat', startDate: day('2007-01-04'), endDate: day('2013-01-02') },
		]);
	});

	it('splits a term at each party switch', () => {
		const [term] = SWITCHER.terms;
		expect(splitAtPartySwitches(term, day('2025-01-03'))).toEqual([
			{ party: 'Democrat', startDate: day('2019-01-03'), endDate: day('2022-12-08') },
			{ party: 'Independent', startDate: day('2022-12-09'), endDate: day('2025-01-03') },
		]);
	});

	it('ends a stretch the day before the next when upstream dates both on the switch day', () => {
		const term = {
			...SWITCHER.terms[0],
			party_affiliations: [
				{ start: '2019-01-03', end: '2024-05-31', party: 'Democrat' },
				{ start: '2024-05-31', end: '2025-01-03', party: 'Independent' },
			],
		};
		expect(splitAtPartySwitches(term, day('2025-01-03')).map((stretch) => stretch.endDate)).toEqual([
			day('2024-05-30'),
			day('2025-01-03'),
		]);
	});
});

describe('effectiveEnds', () => {
	const ends = effectiveEnds(FIXTURE_PEOPLE);

	it('keeps an early departure on its real date', () => {
		expect(ends.get(RESIGNED.terms[0])).toEqual(day('2012-05-03'));
	});

	it('ends a term the day before the next holder of the seat starts', () => {
		expect(ends.get(TWO_STINTS.terms[0])).toEqual(day('2013-01-02'));
		expect(ends.get(BETWEEN_STINTS.terms[0])).toEqual(day('2019-01-02'));
	});

	it('moves a scheduled end that runs past the successor', () => {
		const scheduled = { ...RESIGNED, terms: [{ ...RESIGNED.terms[0], end: '2013-01-03' }] };
		expect(effectiveEnds([scheduled, APPOINTEE]).get(scheduled.terms[0])).toEqual(day('2012-05-08'));
	});
});

describe('planTerms', () => {
	const plan = planTerms(FIXTURE_PEOPLE, FIXTURE_SESSIONS.map(({ year }) => sessionDates(year)));

	it('plans only Senate terms overlapping a session', () => {
		const planned = plan.senators.map((senator) => senator.person.name.last).sort();
		expect(planned).toEqual(['Appointee', 'Resigned', 'Switcher', 'Twostints']);
	});

	it('reports an unmapped party without planning that person', () => {
		expect(plan.errors.map((error) => error.person)).toEqual([WHIG]);
	});
});

describe('importTerms', () => {
	let database: ITestDatabase;
	let result: ITermImportResult;

	beforeAll(async () => {
		database = createTestDatabase();
		const { prisma } = database;
		// The vote importer created Resigned by LIS id alone; congress.gov created
		// Switcher by bioguide alone, before they reached the Senate.
		const party = await prisma.party.create({ data: { name: 'Republican', slug: 'R' } });
		const state = await prisma.state.create({ data: { name: 'Nevada', shortName: 'NV' } });
		await prisma.legislator.create({
			data: { lis_member_id: 'S901', displayName: 'Resigned', partyId: party.id, stateId: state.id },
		});
		await prisma.legislator.create({
			data: { bioguideid: 'F000005', displayName: 'Switcher', partyId: party.id, stateId: state.id },
		});

		const { termDirectory, voteDirectory } = writeFixture(database.directory);
		result = await buildTermImportService(prisma).importTerms(termDirectory, voteDirectory);
	});

	afterAll(() => database.dispose());

	const termsOf = (bioguide: string) =>
		database.prisma.term.findMany({
			where: { legislator: { bioguideid: bioguide } },
			include: { party: true, state: true, senateSeat: true },
			orderBy: { startDate: 'asc' },
		});

	it('fills the missing id on a matched legislator', async () => {
		const resigned = await database.prisma.legislator.findUnique({ where: { lis_member_id: 'S901' } });
		const switcher = await database.prisma.legislator.findUnique({ where: { bioguideid: 'F000005' } });
		expect(resigned?.bioguideid).toBe('F000001');
		expect(switcher?.lis_member_id).toBe('S905');
		expect(result.bioguideFilled).toBe(1);
		expect(result.lisFilled).toBe(1);
	});

	it('creates absent senators, with party and state from their latest term', async () => {
		const appointee = await database.prisma.legislator.findUnique({
			where: { bioguideid: 'F000002' },
			include: { party: true, state: true },
		});
		expect(appointee?.lis_member_id).toBe('S902');
		expect(appointee?.party.slug).toBe('R');
		expect(appointee?.state.shortName).toBe('NV');
		expect(result.created).toBe(2);
	});

	it('records a mid-term appointment in the seat it filled', async () => {
		const [resigned] = await termsOf('F000001');
		const [appointee] = await termsOf('F000002');
		expect(resigned.endDate).toEqual(day('2012-05-03'));
		expect(appointee.startDate).toEqual(day('2012-05-09'));
		expect(appointee.senateSeatId).toBe(resigned.senateSeatId);
		expect(appointee.senateSeat?.class).toBe(1);
	});

	it('records both stints of a senator who held one seat twice', async () => {
		const stints = await termsOf('F000003');
		expect(stints.map((term) => [term.startDate, term.endDate])).toEqual([
			[day('2007-01-04'), day('2013-01-02')],
			[day('2019-01-03'), day('2025-01-03')],
		]);
		expect(new Set(stints.map((term) => term.senateSeatId)).size).toBe(1);
		expect(await termsOf('F000004')).toEqual([]);
	});

	it('writes one row per party across a switch', async () => {
		const switcher = await termsOf('F000005');
		expect(switcher.map((term) => [term.party.slug, term.startDate, term.endDate])).toEqual([
			['D', day('2019-01-03'), day('2022-12-08')],
			['I', day('2022-12-09'), day('2025-01-03')],
		]);
	});

	it('fails an unmapped party alone and leaves House members out', async () => {
		expect(result.failed.map((failure) => failure.name)).toEqual(['Whig Fixture']);
		expect(await database.prisma.legislator.count({ where: { bioguideid: { in: ['F000006', 'F000007'] } } })).toBe(0);
	});

	it('is safe to re-run', async () => {
		const before = await database.prisma.term.count();
		const { termDirectory, voteDirectory } = writeFixture(database.directory);
		await buildTermImportService(database.prisma).importTerms(termDirectory, voteDirectory);
		expect(await database.prisma.term.count()).toBe(before);
		expect(await database.prisma.senateSeat.count()).toBe(3);
	});
});
