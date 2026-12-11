import { Chamber, PrismaClient } from '@prisma/client';

import { IVote } from '../interfaces';

import { LookupCache } from './lookup-cache';

/** The `chamber` value Congress vote files use for the Senate. */
export const SENATE_CHAMBER = 's';
export const SENATE_CHAMBER_NAME = 'Senate';

/**
 * Chamber names by the code vote files use. The stored rows carry the names, so
 * a lookup by bare code would create a duplicate row. To add one, register it here.
 */
const CHAMBER_NAME_BY_CODE: Record<string, string> = {
	[SENATE_CHAMBER]: SENATE_CHAMBER_NAME,
	h: 'House',
};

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

	getOrCreateChamber = (record: IVote) => this.getOrCreateByCode(record.chamber);

	getOrCreateByCode = (code: string) => {
		const normalized = code.trim().toLowerCase();
		return this.lookup.getOrCreate(CHAMBER_NAME_BY_CODE[normalized] ?? code);
	};
}
