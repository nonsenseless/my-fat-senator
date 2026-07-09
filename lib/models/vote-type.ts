import { PrismaClient, VoteType } from '@prisma/client';

import { IVote } from '../interfaces';

import { LookupCache } from './lookup-cache';

export class VoteTypeService {
	private readonly lookup: LookupCache<VoteType>;

	constructor(private database: PrismaClient) {
		this.lookup = new LookupCache<VoteType>(
			() => this.database.voteType.findMany(),
			(name, slug) =>
				this.database.voteType.upsert({
					where: { slug },
					update: {},
					create: { name, slug },
				}),
		);
	}

	preload = () => this.lookup.preload();

	getOrCreateVoteType = (record: IVote) => this.lookup.getOrCreate(record.type);
}
