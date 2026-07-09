import { Chamber, PrismaClient } from '@prisma/client';

import { IVote } from '../interfaces';

import { LookupCache } from './lookup-cache';

export class ChamberService {
	private readonly lookup: LookupCache<Chamber>;

	constructor(private database: PrismaClient) {
		this.lookup = new LookupCache<Chamber>(
			() => this.database.chamber.findMany(),
			(name, slug) =>
				this.database.chamber.upsert({
					where: { slug },
					update: {},
					create: { name, slug },
				}),
		);
	}

	preload = () => this.lookup.preload();

	getOrCreateChamber = (record: IVote) => this.lookup.getOrCreate(record.chamber);
}
