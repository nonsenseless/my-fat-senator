// One-off, idempotent cleanup: deletes every non-Senate vote and its ballots.
// House votes were imported before import-votes became Senate-only; they have
// no terms, so the vote page cannot render them, and Phase 1b's required
// Vote.votedAt would fail on them. Legislators are left alone.
//
// Rollout order: run this before import-votes, which then backfills votedAt
// on the Senate votes that remain.
//
// Run with ts-node; reads DATABASE_URL from the environment.
import { PrismaClient } from '@prisma/client';

import { SENATE_CHAMBER_NAME } from '../lib/models/chamber';

const prisma = new PrismaClient();

const notSenate = { chamber: { name: { not: SENATE_CHAMBER_NAME } } };

async function main() {
	const { ballots, votes } = await prisma.$transaction(
		async (tx) => ({
			ballots: (await tx.ballot.deleteMany({ where: { vote: notSenate } })).count,
			votes: (await tx.vote.deleteMany({ where: notSenate })).count,
		}),
		{ timeout: 120_000 },
	);
	console.log(`Deleted ${votes} non-Senate votes and ${ballots} of their ballots.`);
	console.log(`${await prisma.vote.count()} votes and ${await prisma.ballot.count()} ballots remain.`);
}

main()
	.catch((e) => {
		console.error(e);
		process.exit(1);
	})
	.finally(async () => {
		await prisma.$disconnect();
	});
