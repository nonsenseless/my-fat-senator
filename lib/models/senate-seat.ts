import { PrismaClient } from '@prisma/client';

export class SenateSeatService {
	constructor(private database: PrismaClient) {}

	upsert = (stateId: number, seatClass: number) =>
		this.database.senateSeat.upsert({
			where: { stateId_class: { stateId, class: seatClass } },
			update: {},
			create: { stateId, class: seatClass },
		});
}
