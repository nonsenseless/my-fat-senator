// Fixture data for the Cypress suite. CI starts from an empty database, and
// cypress/e2e/votes.cy.ts needs Senate votes to list, filter and open.
// Kept apart from seed.ts so `prisma migrate dev` never mixes these rows into a
// real imported database. Idempotent: every row is upserted on a unique key.

import { PrismaClient } from "@prisma/client";

import { CensusService } from "../models/census";
import { parseDay } from "../services/congressional-calendar";
import { sessionAttributes } from "../services/session-attributes";

const prisma = new PrismaClient();

const lookup = (name: string, slug = name.toLowerCase().replace(/\W+/g, "_")) => ({ name, slug });

const upsertBySlug = <T extends { slug: string }>(
	delegate: { upsert: (args: { where: { slug: string }; update: object; create: T }) => Promise<{ id: number }> },
	row: T,
) => delegate.upsert({ where: { slug: row.slug }, update: {}, create: row });

// 2014 is the 113th Congress's second session, which the census rule weighs
// with the 2010 census the populations below come from (any 2011–2020 session would do).
const SESSION = "2014";
const CONGRESS = 113;
// Every senator holds a class 1 seat for the whole session.
const SEAT_CLASS = 1;
const TERM_START = parseDay("2013-01-03");
const TERM_END = parseDay("2019-01-02");

const SENATORS = [
	{ bioguideid: "E2E0001", displayName: "Avery", party: "D", state: "CA", population: 37253956 },
	{ bioguideid: "E2E0002", displayName: "Blake", party: "R", state: "TX", population: 25145561 },
	{ bioguideid: "E2E0003", displayName: "Casey", party: "D", state: "NY", population: 19378102 },
	{ bioguideid: "E2E0004", displayName: "Drew", party: "R", state: "WY", population: 563626 },
];

// The list sorts by congressional_vote_id and shows ten rows, so thirteen votes
// fill the first page; only "s100-…" matches the spec's "s100" search, and the
// Nomination votes form a smaller, different set than the default page.
const NOMINATION_VOTES = new Set([101, 102, 103]);
const VOTE_NUMBERS = Array.from({ length: 13 }, (_, i) => 100 + i);

async function seed() {
	const senate = await upsertBySlug(prisma.chamber, lookup("Senate"));
	const nomination = await upsertBySlug(prisma.categoryType, lookup("Nomination"));
	const passage = await upsertBySlug(prisma.categoryType, lookup("Passage"));
	const requires = await upsertBySlug(prisma.requiresType, lookup("1/2"));
	const confirmed = await upsertBySlug(prisma.resultType, lookup("Nomination Confirmed"));
	const passed = await upsertBySlug(prisma.resultType, lookup("Passed"));
	const onNomination = await upsertBySlug(prisma.voteType, lookup("On the Nomination"));
	const onPassage = await upsertBySlug(prisma.voteType, lookup("On Passage of the Bill"));
	const yea = await upsertBySlug(prisma.ballotChoiceType, lookup("Yea"));
	const nay = await upsertBySlug(prisma.ballotChoiceType, lookup("Nay"));
	const parties = {
		D: await upsertBySlug(prisma.party, { name: "Democrat", slug: "D" }),
		R: await upsertBySlug(prisma.party, { name: "Republican", slug: "R" }),
	};

	const census = await prisma.census.upsert({ where: { year: 2010 }, update: {}, create: { year: 2010 } });
	const session = await upsertBySlug(prisma.congressionalSession, {
		...lookup(SESSION),
		...(await sessionAttributes(SESSION, new CensusService(prisma))),
	});

	const legislators = [];
	for (const senator of SENATORS) {
		const state = await prisma.state.upsert({
			where: { shortName: senator.state },
			update: {},
			create: { name: senator.state, shortName: senator.state },
		});
		await prisma.stateCensus.upsert({
			where: { censusId_stateId: { censusId: census.id, stateId: state.id } },
			update: {},
			create: { censusId: census.id, stateId: state.id, population: senator.population },
		});
		const party = parties[senator.party as keyof typeof parties];
		const legislator = await prisma.legislator.upsert({
			where: { bioguideid: senator.bioguideid },
			update: {},
			create: {
				bioguideid: senator.bioguideid,
				displayName: senator.displayName,
				lastName: senator.displayName,
				partyId: party.id,
				stateId: state.id,
			},
		});
		const seat = await prisma.senateSeat.upsert({
			where: { stateId_class: { stateId: state.id, class: SEAT_CLASS } },
			update: {},
			create: { stateId: state.id, class: SEAT_CLASS },
		});
		// The vote page reads party and state from the term covering the vote.
		const term = {
			legislatorId: legislator.id,
			chamberId: senate.id,
			stateId: state.id,
			partyId: party.id,
			senateSeatId: seat.id,
			startDate: TERM_START,
			endDate: TERM_END,
		};
		await prisma.term.upsert({
			where: {
				legislatorId_chamberId_startDate: {
					legislatorId: legislator.id,
					chamberId: senate.id,
					startDate: TERM_START,
				},
			},
			update: {},
			create: term,
		});
		legislators.push(legislator);
	}

	for (const number of VOTE_NUMBERS) {
		const isNomination = NOMINATION_VOTES.has(number);
		const congressionalVoteId = `s${number}-${CONGRESS}.${SESSION}`;
		const vote = await prisma.vote.upsert({
			where: { congressional_vote_id: congressionalVoteId },
			update: {},
			create: {
				congressional_vote_id: congressionalVoteId,
				session: SESSION,
				sourceUrl: `https://www.senate.gov/legislative/LIS/roll_call_votes/vote${CONGRESS}2/vote_${CONGRESS}_2_00${number}.xml`,
				congressional_updated_at: new Date("2014-06-01T00:00:00Z"),
				votedAt: new Date("2014-06-01T16:00:00Z"),
				chamberId: senate.id,
				congressionalSessionId: session.id,
				requiresTypeId: requires.id,
				categoryId: (isNomination ? nomination : passage).id,
				resultTypeId: (isNomination ? confirmed : passed).id,
				voteTypeId: (isNomination ? onNomination : onPassage).id,
			},
		});
		for (const [index, legislator] of legislators.entries()) {
			await prisma.ballot.upsert({
				where: { voteId_legislatorId: { voteId: vote.id, legislatorId: legislator.id } },
				update: {},
				create: {
					voteId: vote.id,
					legislatorId: legislator.id,
					ballotChoiceTypeId: (index % 2 === 0 ? yea : nay).id,
				},
			});
		}
	}

	console.info(`Seeded ${VOTE_NUMBERS.length} e2e votes.`);
}

seed()
	.catch((e) => {
		console.error(e);
		process.exit(1);
	})
	.finally(async () => {
		await prisma.$disconnect();
	});
