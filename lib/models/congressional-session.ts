import { CongressionalSession, PrismaClient } from '@prisma/client';

import { IVote } from '../interfaces';
import { sessionAttributes } from '../services/session-attributes';

import { CensusService } from './census';
import { LookupCache } from './lookup-cache';

export class CongressionalSessionService {
	private readonly lookup: LookupCache<CongressionalSession>;

	constructor(private database: PrismaClient, censusService: CensusService) {
		this.lookup = new LookupCache<CongressionalSession>(
			() => this.database.congressionalSession.findMany(),
			async (name, slug) =>
				this.database.congressionalSession.upsert({
					where: { slug },
					update: {},
					create: { name, slug, ...(await sessionAttributes(name, censusService)) },
				}),
		);
	}

	preload = () => this.lookup.preload();

	findMany = () => this.database.congressionalSession.findMany();

	update = (id: number, data: Partial<Pick<CongressionalSession, 'congress' | 'startDate' | 'endDate' | 'censusId'>>) =>
		this.database.congressionalSession.update({ where: { id }, data });

	getOrCreateCongressionalSession = async (record: IVote) => {
		const session = await this.lookup.getOrCreate(record.session);
		if (session.congress !== null && session.congress !== record.congress) {
			throw new Error(
				`Vote ${record.vote_id} says congress ${record.congress}, but session ${session.name} belongs to the ${session.congress}th.`,
			);
		}
		return session;
	};
}
