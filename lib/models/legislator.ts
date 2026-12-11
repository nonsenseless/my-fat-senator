import { Legislator, Prisma, PrismaClient } from '@prisma/client';

import { IBallot } from '../interfaces';

import { PartyService } from './party';
import { StateService } from './state';

export class LegislatorService {
	private readonly cache = new Map<string, Legislator>();
	private loading: Promise<void> | null = null;
	private loaded = false;

	constructor(
		private database: PrismaClient,
		private partyService: PartyService,
		private stateService: StateService,
	) {}

	public async findMany(getArgs: Prisma.LegislatorFindManyArgs) {
		return this.database.legislator.findMany(getArgs);
	}

	public async findUnique(getArgs: Prisma.LegislatorFindUniqueArgs) {
		return this.database.legislator.findUnique(getArgs);
	}

	public async create(createArgs: Prisma.LegislatorCreateArgs) {
		return this.database.legislator.create(createArgs);
	}

	// So technically we're wrapping calls but we still leak out the prisma signature.
	// I guess at least it's a chokepoint?
	public async update(updateArgs: Prisma.LegislatorUpdateArgs) {
		return this.database.legislator.update(updateArgs);
	}

	/**
	 * Loads every legislator keyed by lis_member_id so a full vote import resolves
	 * members from memory instead of a findFirst per ballot. Safe to call
	 * repeatedly and concurrently.
	 */
	public async preload(): Promise<void> {
		if (this.loaded) {
			return;
		}
		if (!this.loading) {
			this.loading = this.database.legislator.findMany().then((legislators) => {
				this.cache.clear();
				for (const legislator of legislators) {
					if (legislator.lis_member_id) {
						this.cache.set(legislator.lis_member_id, legislator);
					}
				}
				this.loaded = true;
			});
		}
		await this.loading;
	}

	/**
	 * Senate-only: senators are matched and created by their LIS id (the `id`
	 * field on a Senate ballot). `bioguideid` is left null here — the real bioguide
	 * id is backfilled from the Congress.gov API import path, never guessed from the
	 * LIS id. House ballots key on a different id and are rejected upstream in
	 * VoteService before they can reach this method.
	 */
	getOrCreateLegislator = async (record: IBallot): Promise<Legislator> => {
		await this.preload();

		const cached = this.cache.get(record.id);
		if (cached) {
			return cached;
		}

		const [state, party] = await Promise.all([
			this.stateService.getOrCreateState(record),
			this.partyService.getOrCreateParty(record),
		]);

		const legislator = await this.database.legislator.upsert({
			where: { lis_member_id: record.id },
			update: {},
			create: {
				bioguideid: null,
				lis_member_id: record.id,
				displayName: record.display_name,
				firstName: record.first_name,
				lastName: record.last_name,
				partyId: party.id,
				stateId: state.id,
			},
		});
		this.cache.set(record.id, legislator);
		return legislator;
	};
}
