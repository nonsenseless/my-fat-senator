// One-off, idempotent backfill for congressional sessions created before
// sessions carried their congress, dates and census. Sets every session's
// fields from its year through the same rule new sessions use
// (lib/services/session-attributes.ts), including the census link, which
// replaces the links scripts/populate-census-data.ts used to hard-code.
//
// Run with ts-node; reads DATABASE_URL from the environment.
import { PrismaClient } from '@prisma/client';

import { CensusService } from '../lib/models/census';
import { CongressionalSessionService } from '../lib/models/congressional-session';
import { sessionAttributes } from '../lib/services/session-attributes';

const prisma = new PrismaClient();

async function main() {
	const censusService = new CensusService(prisma);
	const sessionService = new CongressionalSessionService(prisma, censusService);
	for (const session of await sessionService.findMany()) {
		const attributes = await sessionAttributes(session.name, censusService);
		if (session.censusId !== attributes.censusId) {
			console.log(`Session ${session.name}: census ${session.censusId ?? 'none'} -> ${attributes.censusId ?? 'none'}`);
		}
		await sessionService.update(session.id, attributes);
		console.log(`Session ${session.name}: congress ${attributes.congress}, ${attributes.startDate.toISOString()} to ${attributes.endDate.toISOString()}`);
	}
}

main()
	.catch((e) => {
		console.error(e);
		process.exit(1);
	})
	.finally(async () => {
		await prisma.$disconnect();
	});
