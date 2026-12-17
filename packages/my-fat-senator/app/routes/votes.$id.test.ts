// @vitest-environment node
import { buildVoteService } from "@my-fat-senator/lib/importer/importer";
import { buildTermImportService } from "@my-fat-senator/lib/services/term-import";
import { ballotFor, SWITCHER, voteRecord, writeFixture } from "@my-fat-senator/lib/test/term-fixture";
import { createTestDatabase, ITestDatabase } from "@my-fat-senator/lib/test/test-database";
import type { LoaderFunctionArgs } from "@remix-run/node";

import type { BallotGroups } from "~/shared/interfaces";

describe("votes.$id loader", () => {
	let database: ITestDatabase;
	let loader: (args: LoaderFunctionArgs) => Promise<Response>;

	beforeAll(async () => {
		database = createTestDatabase();
		const { prisma } = database;
		const { termDirectory, voteDirectory } = writeFixture(database.directory);
		await buildTermImportService(prisma).importTerms(termDirectory, voteDirectory);

		// The loader weighs ballots by census, so give both sessions one.
		const state = await prisma.state.findUniqueOrThrow({ where: { shortName: "AZ" } });
		for (const year of [2010, 2020]) {
			const census = await prisma.census.create({ data: { year } });
			await prisma.stateCensus.create({ data: { censusId: census.id, stateId: state.id, population: 7_000_000 } });
		}
		const voteService = buildVoteService(prisma);
		await voteService.getOrCreateVote(voteRecord("s1-117.2022", "2022-06-01T12:00:00-04:00", [ballotFor(SWITCHER, "D", "AZ")]));
		await voteService.getOrCreateVote(voteRecord("s1-118.2024", "2024-06-01T12:00:00-04:00", [ballotFor(SWITCHER, "I", "AZ")]));

		// The route's Prisma singleton reads DATABASE_URL when first imported.
		process.env.DATABASE_URL = database.url;
		({ loader } = (await import("./votes.$id")) as unknown as { loader: typeof loader });
	});

	afterAll(() => database.dispose());

	const switcherOn = async (name: string) => {
		const response = await loader({
			params: { id: "0" },
			request: new Request(`http://localhost/votes/0?name=${name}`),
			context: {},
		});
		const { ballotGroups } = (await response.json()) as { ballotGroups: BallotGroups };
		return ballotGroups.yea[0].legislator;
	};

	it("shows the party a legislator held on the vote's date", async () => {
		expect((await switcherOn("s1-117.2022")).party.slug).toBe("D");
		expect((await switcherOn("s1-118.2024")).party.slug).toBe("I");
	});

	it("shows the state from the term", async () => {
		expect((await switcherOn("s1-118.2024")).state.shortName).toBe("AZ");
	});
});
