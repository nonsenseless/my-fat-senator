import { CategoryType, PrismaClient } from '@prisma/client';

import { IVote } from '../interfaces';

import { LookupCache } from './lookup-cache';

export class CategoryTypeService {
	private readonly lookup: LookupCache<CategoryType>;

	constructor(private database: PrismaClient) {
		this.lookup = new LookupCache<CategoryType>(
			() => this.database.categoryType.findMany(),
			(name, slug) =>
				this.database.categoryType.upsert({
					where: { slug },
					update: {},
					create: { name, slug },
				}),
		);
	}

	preload = () => this.lookup.preload();

	getOrCreateCategoryType = (record: IVote) => this.lookup.getOrCreate(record.category);
}
