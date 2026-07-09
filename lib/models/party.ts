import { Party, PrismaClient } from '@prisma/client';

import { IBallot } from '../interfaces';

import { LookupCache } from './lookup-cache';

export class PartyService {
	private readonly lookup: LookupCache<Party>;

	constructor(private database: PrismaClient) {
		this.lookup = new LookupCache<Party>(
			() => this.database.party.findMany(),
			(name, slug) =>
				this.database.party.upsert({
					where: { slug },
					update: {},
					create: { name, slug },
				}),
		);
	}

	preload = () => this.lookup.preload();

	getOrCreateParty = (record: IBallot) => this.lookup.getOrCreate(record.party);
}
