// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildVoteService } from '../importer/importer';
import { buildTermImportService } from '../services/term-import';
import { APPOINTEE, ballotFor, RESIGNED, SWITCHER, voteRecord, writeFixture } from '../test/term-fixture';
import { createTestDatabase, ITestDatabase } from '../test/test-database';

import { VoteService } from './vote';

describe('VoteService term checks', () => {
	let database: ITestDatabase;
	let voteService: VoteService;

	beforeAll(async () => {
		database = createTestDatabase();
		const { termDirectory, voteDirectory } = writeFixture(database.directory);
		await buildTermImportService(database.prisma).importTerms(termDirectory, voteDirectory);
		voteService = buildVoteService(database.prisma);
	});

	afterAll(() => database.dispose());

	it('writes votedAt from the vote date', async () => {
		const record = voteRecord('s10-112.2012', '2012-03-01T14:00:00-05:00', [ballotFor(RESIGNED, 'R', 'NV')]);
		const vote = await voteService.getOrCreateVote(record);
		expect(vote?.votedAt).toEqual(new Date('2012-03-01T19:00:00Z'));
		expect(vote?.ballots).toHaveLength(1);
	});

	it('fails a vote whose legislator holds no term on its date, and writes nothing', async () => {
		// Resigned left on May 3; Appointee arrived May 9.
		const record = voteRecord('s20-112.2012', '2012-05-07T14:00:00-04:00', [
			ballotFor(RESIGNED, 'R', 'NV'),
			ballotFor(SWITCHER, 'D', 'AZ'),
		]);
		await expect(voteService.getOrCreateVote(record)).rejects.toThrow(/no Senate term covers Resigned/);
		expect(await database.prisma.vote.count({ where: { congressional_vote_id: 's20-112.2012' } })).toBe(0);
	});

	it('gives an existing vote its votedAt when it has none', async () => {
		const record = voteRecord('s30-112.2012', '2012-06-01T12:00:00-04:00', [ballotFor(APPOINTEE, 'R', 'NV')]);
		await voteService.getOrCreateVote(record);
		await database.prisma.vote.update({ where: { congressional_vote_id: 's30-112.2012' }, data: { votedAt: null } });

		const backfilledBefore = voteService.counts.votedAtBackfilled;
		const vote = await voteService.getOrCreateVote(record);
		expect(vote?.votedAt).toEqual(new Date('2012-06-01T16:00:00Z'));
		expect(voteService.counts.votedAtBackfilled).toBe(backfilledBefore + 1);
	});

	it('warns when the ballot letters disagree with the term', async () => {
		// The Senate clerk still listed Switcher as a Democrat after the switch.
		const record = voteRecord('s40-118.2024', '2024-03-01T12:00:00-05:00', [ballotFor(SWITCHER, 'D', 'AZ')]);
		await voteService.getOrCreateVote(record);
		expect([...voteService.mismatches.values()]).toEqual([
			expect.objectContaining({ ballot: 'D-AZ', term: 'I-AZ', votes: 1, firstVoteId: 's40-118.2024' }),
		]);
	});
});
