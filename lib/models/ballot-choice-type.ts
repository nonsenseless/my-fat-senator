import { BallotChoiceType, PrismaClient } from '@prisma/client';

import { IBallot } from '../interfaces';

import { LookupCache } from './lookup-cache';

export class BallotChoiceTypeService {
	private readonly lookup: LookupCache<BallotChoiceType>;

	constructor(private database: PrismaClient) {
		this.lookup = new LookupCache<BallotChoiceType>(
			() => this.database.ballotChoiceType.findMany(),
			(name, slug) =>
				this.database.ballotChoiceType.upsert({
					where: { slug },
					update: {},
					create: { name, slug },
				}),
		);
	}

	preload = () => this.lookup.preload();

	getOrCreateBallotChoiceType = (record: IBallot) => this.lookup.getOrCreate(record.vote);
}
