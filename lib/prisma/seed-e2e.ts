// Fixture data for the Cypress suite. CI starts from an empty database, and
// cypress/e2e/votes.cy.ts needs Senate votes to list, filter and open.
// Kept apart from seed.ts so `prisma migrate dev` never mixes these rows into a
// real imported database. Idempotent: every row is upserted on a unique key.

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const lookup = (name: string, slug = name.toLowerCase().replace(/\W+/g, "_")) => ({ name, slug });

const upsertBySlug = <T extends { slug: string }>(
	delegate: { upsert: (args: { where: { slug: string }; update: object; create: T }) => Promise<{ id: number }> },
	row: T,
) => delegate.upsert({ where: { slug: row.slug }, update: {}, create: row });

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
	const session = await upsertBySlug(prisma.congressionalSession, { ...lookup("2012"), censusId: census.id });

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
		legislators.push(
			await prisma.legislator.upsert({
				where: { bioguideid: senator.bioguideid },
				update: {},
				create: {
					bioguideid: senator.bioguideid,
					displayName: senator.displayName,
					lastName: senator.displayName,
					partyId: parties[senator.party as keyof typeof parties].id,
					stateId: state.id,
				},
			}),
		);
	}

	for (const number of VOTE_NUMBERS) {
		const isNomination = NOMINATION_VOTES.has(number);
		const congressionalVoteId = `s${number}-112.2012`;
		const vote = await prisma.vote.upsert({
			where: { congressional_vote_id: congressionalVoteId },
			update: {},
			create: {
				congressional_vote_id: congressionalVoteId,
				session: "2012",
				sourceUrl: `https://www.senate.gov/legislative/LIS/roll_call_votes/vote1122/vote_112_2_00${number}.xml`,
				congressional_updated_at: new Date("2012-06-01T00:00:00Z"),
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
