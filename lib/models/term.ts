import { Prisma } from '@prisma/client';

import { capitolDay } from '../services/congressional-calendar';

const withPartyAndState = {
	party: { select: { id: true, slug: true } },
	state: { select: { id: true, shortName: true } },
} satisfies Prisma.TermInclude;

export type TermWithPartyAndState = Prisma.TermGetPayload<{ include: typeof withPartyAndState }>;

export class TermService {
	constructor(private database: Prisma.TransactionClient) {}

	upsert = (term: Prisma.TermUncheckedCreateInput) =>
		this.database.term.upsert({
			where: {
				legislatorId_chamberId_startDate: {
					legislatorId: term.legislatorId,
					chamberId: term.chamberId,
					startDate: term.startDate,
				},
			},
			update: term,
			create: term,
		});

	/**
	 * Each legislator's term covering `at`, judged by the calendar day in
	 * Washington (term dates are inclusive days). Legislators with no covering
	 * term are absent from the map.
	 */
	termsOn = async (legislatorIds: number[], at: Date): Promise<Map<number, TermWithPartyAndState>> => {
		const day = capitolDay(at);
		const terms = await this.database.term.findMany({
			where: {
				legislatorId: { in: legislatorIds },
				startDate: { lte: day },
				endDate: { gte: day },
			},
			include: withPartyAndState,
			orderBy: { startDate: 'asc' },
		});
		// Later starts win, should two terms ever share a day.
		return new Map(terms.map((term) => [term.legislatorId, term]));
	};
}
