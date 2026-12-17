import { PrismaClient, State } from '@prisma/client';

import { IBallot } from '../interfaces';

import { LookupCache } from './lookup-cache';

export class StateService {
	private readonly lookup: LookupCache<State>;

	constructor(private database: PrismaClient) {
		// State keys on `shortName`, the postal abbreviation the vote files use.
		this.lookup = new LookupCache<State>(
			() => this.database.state.findMany(),
			(name, slug) =>
				this.database.state.upsert({
					where: { shortName: slug },
					update: {},
					create: { name, shortName: slug },
				}),
			{ ofRow: (state) => state.shortName, ofValue: (code) => code.trim().toUpperCase() },
		);
	}

	preload = () => this.lookup.preload();

	getOrCreateState = (record: IBallot) => this.getOrCreateByCode(record.state);

	/** Finds a state by postal code ("WI"), creating it if absent. */
	getOrCreateByCode = (code: string) => this.lookup.getOrCreate(code);
}
