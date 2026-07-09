import { PrismaClient, ResultType } from '@prisma/client';

import { IVote } from '../interfaces';

import { LookupCache } from './lookup-cache';

export class ResultTypeService {
	private readonly lookup: LookupCache<ResultType>;

	constructor(private database: PrismaClient) {
		this.lookup = new LookupCache<ResultType>(
			() => this.database.resultType.findMany(),
			(name, slug) =>
				this.database.resultType.upsert({
					where: { slug },
					update: {},
					create: { name, slug },
				}),
		);
	}

	preload = () => this.lookup.preload();

	getOrCreateResultType = (record: IVote) => this.lookup.getOrCreate(record.result);
}
