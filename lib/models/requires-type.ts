import { PrismaClient, RequiresType } from '@prisma/client';

import { IVote } from '../interfaces';

import { LookupCache } from './lookup-cache';

export class RequiresTypeService {
	private readonly lookup: LookupCache<RequiresType>;

	constructor(private database: PrismaClient) {
		this.lookup = new LookupCache<RequiresType>(
			() => this.database.requiresType.findMany(),
			(name, slug) =>
				this.database.requiresType.upsert({
					where: { slug },
					update: {},
					create: { name, slug },
				}),
		);
	}

	preload = () => this.lookup.preload();

	getOrCreateRequiresType = (record: IVote) => this.lookup.getOrCreate(record.requires);
}
