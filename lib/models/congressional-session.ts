import { CongressionalSession, PrismaClient } from '@prisma/client';

import { IVote } from '../interfaces';

import { LookupCache } from './lookup-cache';

export class CongressionalSessionService {
	private readonly lookup: LookupCache<CongressionalSession>;

	constructor(private database: PrismaClient) {
		this.lookup = new LookupCache<CongressionalSession>(
			() => this.database.congressionalSession.findMany(),
			(name, slug) =>
				this.database.congressionalSession.upsert({
					where: { slug },
					update: {},
					create: { name, slug },
				}),
		);
	}

	preload = () => this.lookup.preload();

	getOrCreateCongressionalSession = (record: IVote) => this.lookup.getOrCreate(record.session);
}
