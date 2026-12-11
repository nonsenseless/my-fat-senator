import * as fs from 'node:fs';
import * as path from 'node:path';

import { Legislator, PrismaClient } from '@prisma/client';

import { CensusService } from '../models/census';
import { ChamberService, SENATE_CHAMBER } from '../models/chamber';
import { CongressionalSessionService } from '../models/congressional-session';
import { LegislatorService } from '../models/legislator';
import { PartyService } from '../models/party';
import { SenateSeatService } from '../models/senate-seat';
import { StateService } from '../models/state';
import { TermService } from '../models/term';

import { addDays, parseDay, sessionDates, sessionYear } from './congressional-calendar';
import { HttpService } from './http.service';

// --- Upstream shapes (unitedstates/congress-legislators) -------------------

export interface IUpstreamPartyAffiliation {
	start: string;
	end: string;
	party: string;
}

export interface IUpstreamTerm {
	type: 'sen' | 'rep';
	start: string;
	end: string;
	state: string;
	class?: number;
	party?: string;
	party_affiliations?: IUpstreamPartyAffiliation[];
}

export interface IUpstreamPerson {
	id: { bioguide?: string; lis?: string };
	name: { first: string; last: string; official_full?: string };
	terms: IUpstreamTerm[];
}

// --- Source files -----------------------------------------------------------

/** GitHub Pages host of the dataset. theunitedstates.io serves the same branch. */
const UPSTREAM_BASE_URL = 'https://unitedstates.github.io/congress-legislators';
/** The branch the Pages host serves; its commit names the main-branch commit it was built from. */
const UPSTREAM_BRANCH_URL = 'https://api.github.com/repos/unitedstates/congress-legislators/branches/gh-pages';
const UPSTREAM_FILES = ['legislators-current.json', 'legislators-historical.json'];
const UPSTREAM_VERSION_FILE = 'upstream-version.json';

/** Where import-terms keeps its downloads, inside the importer's source directory. */
export const termSourceDirectory = (sourceDirectory: string) => path.join(sourceDirectory, 'congress-legislators');

export interface IUpstreamVersion {
	pagesCommit: string;
	/** The main-branch commit the Pages build names, when its message carries one. */
	mainCommit: string | null;
	committedAt: string;
	downloadedAt: string;
}

interface IGitHubBranch {
	commit: { sha: string; commit: { message: string; committer: { date: string } } };
}

/**
 * Downloads both legislator files into `directory` and writes the upstream
 * commit beside them, so a rebuild can tell which data it read.
 */
export const downloadUpstream = async (directory: string, http = new HttpService()): Promise<IUpstreamVersion> => {
	fs.mkdirSync(directory, { recursive: true });
	const branch = await http.get<IGitHubBranch>(UPSTREAM_BRANCH_URL);
	for (const file of UPSTREAM_FILES) {
		const body = await http.get<string>(`${UPSTREAM_BASE_URL}/${file}`, {
			responseType: 'text',
			transformResponse: (data) => data,
		});
		fs.writeFileSync(path.join(directory, file), body);
	}
	const version: IUpstreamVersion = {
		pagesCommit: branch.commit.sha,
		mainCommit: /@ ([0-9a-f]{40})/.exec(branch.commit.commit.message)?.[1] ?? null,
		committedAt: branch.commit.commit.committer.date,
		downloadedAt: new Date().toISOString(),
	};
	fs.writeFileSync(path.join(directory, UPSTREAM_VERSION_FILE), JSON.stringify(version, null, 2) + '\n');
	return version;
};

export const readUpstream = (directory: string): { people: IUpstreamPerson[]; version: IUpstreamVersion | null } => {
	const people = UPSTREAM_FILES.flatMap(
		(file) => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf-8')) as IUpstreamPerson[],
	);
	const versionPath = path.join(directory, UPSTREAM_VERSION_FILE);
	const version = fs.existsSync(versionPath)
		? (JSON.parse(fs.readFileSync(versionPath, 'utf-8')) as IUpstreamVersion)
		: null;
	return { people, version };
};

// --- Party mapping ----------------------------------------------------------

/**
 * Upstream party names to the `Party.slug` the vote files' ballot letters land
 * on. To add a party, register it here.
 */
export const PARTY_SLUG_BY_UPSTREAM_NAME: Record<string, string> = {
	Democrat: 'D',
	Republican: 'R',
	Independent: 'I',
};

export const partySlugFor = (upstreamName: string | undefined): string => {
	const slug = upstreamName === undefined ? undefined : PARTY_SLUG_BY_UPSTREAM_NAME[upstreamName];
	if (!slug) {
		throw new Error(`Unmapped party "${upstreamName}". Register it in PARTY_SLUG_BY_UPSTREAM_NAME.`);
	}
	return slug;
};

// --- Planning (pure) --------------------------------------------------------

export interface IDateWindow {
	startDate: Date;
	endDate: Date;
}

/** One `Term` row to write: a stretch of a Senate term under one party. */
export interface IPlannedTerm {
	state: string;
	seatClass: number;
	partySlug: string;
	startDate: Date;
	endDate: Date;
}

export interface ISenatorPlan {
	person: IUpstreamPerson;
	terms: IPlannedTerm[];
}

export interface ITermPlan {
	senators: ISenatorPlan[];
	errors: { person: IUpstreamPerson; error: Error }[];
	/** Terms whose end moved to the day before the next holder of the seat took it. */
	endsTrimmed: number;
	/** Extra rows from mid-term party switches. */
	partySplits: number;
}

const senateTerms = (person: IUpstreamPerson) => person.terms.filter((term) => term.type === 'sen');

const seatKey = (term: IUpstreamTerm) => `${term.state}-${term.class}`;

/**
 * Each Senate term's last day. Upstream ends early departures on their real
 * date, but a handover is dated the same day at both ends (the old term's end is
 * the new one's start). Term days are inclusive, so a term ends the day before
 * the next term in its seat starts, whoever holds it.
 */
export const effectiveEnds = (people: IUpstreamPerson[]): Map<IUpstreamTerm, Date> => {
	const bySeat = new Map<string, IUpstreamTerm[]>();
	for (const term of people.flatMap(senateTerms)) {
		bySeat.set(seatKey(term), [...(bySeat.get(seatKey(term)) ?? []), term]);
	}

	const ends = new Map<IUpstreamTerm, Date>();
	for (const terms of bySeat.values()) {
		terms.sort((a, b) => a.start.localeCompare(b.start));
		terms.forEach((term, index) => {
			const end = parseDay(term.end);
			const next = terms[index + 1];
			const beforeNext = next ? addDays(parseDay(next.start), -1) : null;
			ends.set(term, beforeNext && beforeNext < end ? beforeNext : end);
		});
	}
	return ends;
};

/**
 * Splits a term into one stretch per party held. Without `party_affiliations`
 * the whole term is one stretch under `party`.
 */
export const splitAtPartySwitches = (
	term: IUpstreamTerm,
	endDate: Date,
): { party: string | undefined; startDate: Date; endDate: Date }[] => {
	const startDate = parseDay(term.start);
	const affiliations = [...(term.party_affiliations ?? [])].sort((a, b) => a.start.localeCompare(b.start));
	if (affiliations.length === 0) {
		return [{ party: term.party, startDate, endDate }];
	}

	return affiliations
		.map((affiliation, index) => {
			const next = affiliations[index + 1];
			const ends = [parseDay(affiliation.end), endDate];
			if (next) {
				ends.push(addDays(parseDay(next.start), -1));
			}
			const start = parseDay(affiliation.start);
			return {
				party: affiliation.party,
				startDate: start < startDate ? startDate : start,
				endDate: new Date(Math.min(...ends.map((end) => end.getTime()))),
			};
		})
		.filter((stretch) => stretch.startDate <= stretch.endDate);
};

const overlapsAny = (startDate: Date, endDate: Date, windows: IDateWindow[]) =>
	windows.some((window) => startDate < window.endDate && endDate >= window.startDate);

/**
 * Plans the `Term` rows for every Senate term overlapping one of `windows`. A
 * person with an unmapped party is reported in `errors` and planned no rows.
 */
export const planTerms = (people: IUpstreamPerson[], windows: IDateWindow[]): ITermPlan => {
	const ends = effectiveEnds(people);
	const plan: ITermPlan = { senators: [], errors: [], endsTrimmed: 0, partySplits: 0 };

	for (const person of people) {
		const kept = senateTerms(person).filter((term) =>
			overlapsAny(parseDay(term.start), ends.get(term) as Date, windows),
		);
		if (kept.length === 0) {
			continue;
		}
		try {
			const terms = kept.flatMap((term) => {
				const endDate = ends.get(term) as Date;
				if (term.class === undefined) {
					throw new Error(`Senate term starting ${term.start} has no class.`);
				}
				if (endDate.getTime() !== parseDay(term.end).getTime()) {
					plan.endsTrimmed++;
				}
				const stretches = splitAtPartySwitches(term, endDate);
				plan.partySplits += stretches.length - 1;
				return stretches.map((stretch) => ({
					state: term.state,
					seatClass: term.class as number,
					partySlug: partySlugFor(stretch.party),
					startDate: stretch.startDate,
					endDate: stretch.endDate,
				}));
			});
			plan.senators.push({ person, terms });
		} catch (error) {
			plan.errors.push({ person, error: error as Error });
		}
	}
	return plan;
};

// --- Sessions in scope ------------------------------------------------------

/**
 * Session years with vote files under `<source>/<congress>/votes/<year>`, the
 * layout the unitedstates/congress scrapers write.
 */
export const sessionYearsInVoteDirectory = (sourceDirectory: string): number[] => {
	const numericEntries = (directory: string) =>
		fs.existsSync(directory) ? fs.readdirSync(directory).filter((entry) => /^\d+$/.test(entry)) : [];
	return numericEntries(sourceDirectory).flatMap((congress) =>
		numericEntries(path.join(sourceDirectory, congress, 'votes')).map(Number),
	);
};

// --- Import -----------------------------------------------------------------

export interface ITermImportResult {
	version: IUpstreamVersion | null;
	sessionYears: number[];
	senatorsPlanned: number;
	matchedByBioguide: number;
	matchedByLis: number;
	bioguideFilled: number;
	lisFilled: number;
	created: number;
	seats: number;
	terms: number;
	partySplits: number;
	endsTrimmed: number;
	failed: { name: string; error: string }[];
}

export const buildTermImportService = (prisma: PrismaClient) => {
	const partyService = new PartyService(prisma);
	const stateService = new StateService(prisma);
	return new TermImportService(
		new LegislatorService(prisma, partyService, stateService),
		partyService,
		stateService,
		new ChamberService(prisma),
		new SenateSeatService(prisma),
		new TermService(prisma),
		new CongressionalSessionService(prisma, new CensusService(prisma)),
	);
};

const displayNameOf = (person: IUpstreamPerson) => person.name.official_full ?? `${person.name.first} ${person.name.last}`;

export class TermImportService {
	constructor(
		private legislatorService: LegislatorService,
		private partyService: PartyService,
		private stateService: StateService,
		private chamberService: ChamberService,
		private senateSeatService: SenateSeatService,
		private termService: TermService,
		private congressionalSessionService: CongressionalSessionService,
	) {}

	/**
	 * Imports Senate terms from the legislator files in `termDirectory` for every
	 * session in the database or among the vote files in `voteDirectory`.
	 */
	async importTerms(termDirectory: string, voteDirectory: string): Promise<ITermImportResult> {
		const { people, version } = readUpstream(termDirectory);
		const storedSessions = await this.congressionalSessionService.findMany();
		const sessionYears = [
			...new Set([
				...storedSessions.map((session) => sessionYear(session.name)),
				...sessionYearsInVoteDirectory(voteDirectory),
			]),
		].sort();
		const plan = planTerms(people, sessionYears.map(sessionDates));

		const result: ITermImportResult = {
			version,
			sessionYears,
			senatorsPlanned: plan.senators.length,
			matchedByBioguide: 0,
			matchedByLis: 0,
			bioguideFilled: 0,
			lisFilled: 0,
			created: 0,
			seats: 0,
			terms: 0,
			partySplits: plan.partySplits,
			endsTrimmed: plan.endsTrimmed,
			failed: plan.errors.map(({ person, error }) => ({ name: displayNameOf(person), error: error.message })),
		};

		const senate = await this.chamberService.getOrCreateByCode(SENATE_CHAMBER);
		const seatIds = new Set<number>();
		for (const senator of plan.senators) {
			try {
				const legislator = await this.matchOrCreate(senator, result);
				for (const term of senator.terms) {
					const state = await this.stateService.getOrCreateByCode(term.state);
					const party = await this.partyService.getOrCreateBySlug(term.partySlug);
					const seat = await this.senateSeatService.upsert(state.id, term.seatClass);
					seatIds.add(seat.id);
					await this.termService.upsert({
						legislatorId: legislator.id,
						chamberId: senate.id,
						stateId: state.id,
						partyId: party.id,
						senateSeatId: seat.id,
						startDate: term.startDate,
						endDate: term.endDate,
					});
					result.terms++;
				}
			} catch (error) {
				console.error(`Term import failed for ${displayNameOf(senator.person)}:`, error);
				result.failed.push({ name: displayNameOf(senator.person), error: (error as Error).message });
			}
		}
		result.seats = seatIds.size;
		return result;
	}

	/**
	 * Finds the senator by bioguide id, then LIS id, and fills whichever id is
	 * missing. Creates the senator when neither matches: senators who cast no
	 * imported ballot still hold seats.
	 */
	private async matchOrCreate(senator: ISenatorPlan, result: ITermImportResult): Promise<Legislator> {
		const { bioguide, lis } = senator.person.id;
		const [byBioguide, byLis] = await Promise.all([
			bioguide ? this.legislatorService.findUnique({ where: { bioguideid: bioguide } }) : null,
			lis ? this.legislatorService.findUnique({ where: { lis_member_id: lis } }) : null,
		]);
		if (byBioguide && byLis && byBioguide.id !== byLis.id) {
			throw new Error(
				`Bioguide ${bioguide} matches legislator ${byBioguide.id} but LIS ${lis} matches legislator ${byLis.id}.`,
			);
		}

		const match = byBioguide ?? byLis;
		if (match && ((match.bioguideid && bioguide && match.bioguideid !== bioguide) ||
			(match.lis_member_id && lis && match.lis_member_id !== lis))) {
			console.warn(
				`Legislator ${match.id} (${match.displayName}) holds bioguide ${match.bioguideid} and LIS ` +
					`${match.lis_member_id}; congress-legislators says ${bioguide} and ${lis}. Left unchanged.`,
			);
		}
		if (match) {
			if (byBioguide) {
				result.matchedByBioguide++;
			} else {
				result.matchedByLis++;
			}
			const fill = {
				...(!match.bioguideid && bioguide ? { bioguideid: bioguide } : {}),
				...(!match.lis_member_id && lis ? { lis_member_id: lis } : {}),
			};
			if (Object.keys(fill).length === 0) {
				return match;
			}
			result.bioguideFilled += fill.bioguideid ? 1 : 0;
			result.lisFilled += fill.lis_member_id ? 1 : 0;
			return this.legislatorService.update({ where: { id: match.id }, data: fill });
		}

		// Phase 1a: Legislator.partyId and stateId stay required until Phase 1b
		// drops them, so a new senator takes both from their latest term.
		const latest = senator.terms.reduce((a, b) => (b.startDate > a.startDate ? b : a));
		const [state, party] = await Promise.all([
			this.stateService.getOrCreateByCode(latest.state),
			this.partyService.getOrCreateBySlug(latest.partySlug),
		]);
		result.created++;
		return this.legislatorService.create({
			data: {
				bioguideid: bioguide ?? null,
				lis_member_id: lis ?? null,
				displayName: senator.person.name.last,
				firstName: senator.person.name.first,
				lastName: senator.person.name.last,
				partyId: party.id,
				stateId: state.id,
			},
		});
	}
}
