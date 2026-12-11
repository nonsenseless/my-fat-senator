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
			{ ofRow: (party) => party.slug, ofValue: (letter) => letter.trim().toUpperCase() },
		);
	}

	preload = () => this.lookup.preload();

	getOrCreateParty = (record: IBallot) => this.getOrCreateBySlug(record.party);

	/** Finds a party by its stored letters ("R", "D", "I"), creating it if absent. */
	getOrCreateBySlug = (slug: string) => this.lookup.getOrCreate(slug);
}
