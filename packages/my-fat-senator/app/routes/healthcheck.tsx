// learn more: https://fly.io/docs/reference/configuration/#services-http_checks
import { prisma } from "@my-fat-senator/lib/prisma/db.server";

export const loader = async () => {
	try {
		// If we can run a trivial query, the database is reachable. `SELECT 1` is
		// the cheapest possible probe, so the check stays fast and dependency-light.
		await prisma.$queryRaw`SELECT 1`;
		return new Response("OK");
	} catch (error: unknown) {
		console.error("healthcheck ❌", { error });
		return new Response("ERROR", { status: 500 });
	}
};
