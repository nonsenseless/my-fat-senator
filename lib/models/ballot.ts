import { Prisma, PrismaClient } from '@prisma/client';

import { IBallot } from '../interfaces/';

import { BallotChoiceTypeService } from './ballot-choice-type';
import { LegislatorService } from './legislator';

export interface IResolvedBallot {
	legislatorId: number;
	ballotChoiceTypeId: number;
}

export class BallotService {
	constructor(private database: PrismaClient,
		private ballotChoiceTypeService: BallotChoiceTypeService,
		private legislatorService: LegislatorService
	) {

	}

	/**
	 * Resolves each incoming ballot to its legislator + ballot-choice-type ids
	 * using the cached lookup services. Runs before the vote transaction so the
	 * transaction itself only writes Vote + Ballot rows.
	 */
	async resolveBallots(incoming: IBallot[]): Promise<IResolvedBallot[]> {
		const resolved: IResolvedBallot[] = [];
		for (const record of incoming) {
			const legislator = await this.legislatorService.getOrCreateLegislator(record);
			const ballotChoiceType = await this.ballotChoiceTypeService.getOrCreateBallotChoiceType(record);
			resolved.push({
				legislatorId: legislator.id,
				ballotChoiceTypeId: ballotChoiceType.id,
			});
		}
		return resolved;
	}

	/**
	 * Inserts every resolved ballot that isn't already recorded for this vote in a
	 * single createMany. Existing (voteId, legislatorId) pairs are skipped so the
	 * import stays idempotent, and duplicates within the same file are collapsed
	 * (a legislator can appear only once per vote). Must run inside the caller's
	 * vote transaction so the vote and its ballots commit atomically.
	 * @returns the number of ballots inserted.
	 */
	async createMissingBallots(
		tx: Prisma.TransactionClient,
		voteId: number,
		resolved: IResolvedBallot[],
	): Promise<number> {
		const existing = await tx.ballot.findMany({
			where: { voteId },
			select: { legislatorId: true },
		});
		const seen = new Set(existing.map((ballot) => ballot.legislatorId));

		const data: Prisma.BallotCreateManyInput[] = [];
		for (const ballot of resolved) {
			if (seen.has(ballot.legislatorId)) {
				continue;
			}
			seen.add(ballot.legislatorId);
			data.push({
				voteId,
				legislatorId: ballot.legislatorId,
				ballotChoiceTypeId: ballot.ballotChoiceTypeId,
			});
		}

		if (data.length > 0) {
			await tx.ballot.createMany({ data });
		}
		return data.length;
	}
}
