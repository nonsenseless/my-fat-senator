import { PrismaClient } from '@prisma/client';

import { IBallot, IBallots, IVote, IVoteType } from '../interfaces/';
import { FileService } from '../services/file';

import { BallotService } from './ballot';
import { CategoryTypeService } from './category-type';
import { ChamberService } from './chamber';
import { CongressionalSessionService } from './congressional-session';
import { RequiresTypeService } from './requires-type';
import { ResultTypeService } from './result-type';
import { VoteTypeService } from './vote-type';

/** The `chamber` value Congress vote files use for the Senate. */
const SENATE_CHAMBER = 's';

export class VoteService {
	constructor(private database: PrismaClient,
		private ballotService: BallotService,
		private categoryTypeService: CategoryTypeService,
		private chamberService: ChamberService,
		private congressionalSessionService: CongressionalSessionService,
		private requiresTypeService: RequiresTypeService,
		private resultTypeService: ResultTypeService,
		private voteTypeService: VoteTypeService
	) {

	}

	/**
	 * Imports a vote from a Congress Vote file to local schema. Only supports JSON files.
	 * @param path
	 * @returns Vote or null if the path didn't resolve.
	 */
	async importVote(path: string) {
		const file = this.fileToVote(path);
		if (file) {
			return this.getOrCreateVote(file);
		}
		return null;
	}

	/**
	 * Massages data from the format provided by congress to match our internal schema.
	 * @param path
	 * @returns
	 */
	private fileToVote(path: string): IVote | null {
		const file = FileService.tryGetJSON(path) as IVote;
		if (!file) {
			return null;
		}
		const votes = file.votes as IBallots;
		if (votes == null) {
			return null;
		}

		// Congress doesn't actually put the vote *on* the vote record so we have to massage it.
		file.ballots = [];
		Object.values(IVoteType).forEach((type: IVoteType) => {
			const votesOfType = votes[type] || [];
			file.ballots = file.ballots.concat(votesOfType.map((vote: IBallot) => {
				vote.vote = type;
				return vote;
			}));
		})

		return file;
	}

	/**
	 * Rejects non-Senate vote files. The vote-file import path maps members by
	 * their LIS id, which only exists for senators; House files use bioguide ids
	 * and different ballot-choice keys (Aye/No), so importing them here would
	 * silently drop ballots and corrupt legislator identity. House data must go
	 * through a dedicated path.
	 */
	private assertSenate(record: IVote): void {
		const chamber = (record.chamber ?? '').trim().toLowerCase();
		if (chamber !== SENATE_CHAMBER) {
			throw new Error(
				`Refusing to import non-Senate vote ${record.vote_id} (chamber="${record.chamber}"). ` +
					`The vote-file importer is Senate-only.`,
			);
		}
	}

	async getOrCreateVote(record: IVote) {
		this.assertSenate(record);

		// Resolve reference data up front (cached; created outside the vote
		// transaction, since it is shared idempotent lookup data).
		const [category, chamber, congressionalSession, requiresType, resultType, voteType] = await Promise.all([
			this.categoryTypeService.getOrCreateCategoryType(record),
			this.chamberService.getOrCreateChamber(record),
			this.congressionalSessionService.getOrCreateCongressionalSession(record),
			this.requiresTypeService.getOrCreateRequiresType(record),
			this.resultTypeService.getOrCreateResultType(record),
			this.voteTypeService.getOrCreateVoteType(record),
		]);

		const resolvedBallots = await this.ballotService.resolveBallots(record.ballots);

		// Create the vote and its ballots atomically so a mid-import failure leaves
		// no partial vote behind.
		await this.database.$transaction(async (tx) => {
			let vote = await tx.vote.findFirst({
				where: { congressional_vote_id: record.vote_id },
			});

			if (!vote) {
				vote = await tx.vote.create({
					data: {
						categoryId: category.id,
						chamberId: chamber.id,
						congressionalSessionId: congressionalSession.id,
						requiresTypeId: requiresType.id,
						resultTypeId: resultType.id,
						voteTypeId: voteType.id,
						congressional_vote_id: record.vote_id,
						congressional_updated_at: record.updated_at,
						session: record.session,
						sourceUrl: record.source_url,
					},
				});
			}

			await this.ballotService.createMissingBallots(tx, vote.id, resolvedBallots);
		});

		return this.database.vote.findFirst({
			where: { congressional_vote_id: record.vote_id },
			include: { ballots: true },
		});
	}

}
