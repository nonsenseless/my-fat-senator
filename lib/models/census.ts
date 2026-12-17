import { PrismaClient } from '@prisma/client';

export class CensusService {
	constructor(private database: PrismaClient) {}

	findByYear = (year: number) => this.database.census.findUnique({ where: { year } });
}
