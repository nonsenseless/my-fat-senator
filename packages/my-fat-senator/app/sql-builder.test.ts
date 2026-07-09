import { SqlBuilder, type IQuerySpecification } from "@my-fat-senator/lib/prisma/sql.server";
import type { Prisma, PrismaClient } from "@prisma/client";

// Minimal stand-in for `Prisma.VoteFieldRefs`: `unsafeBuildWhere` only iterates
// the object's keys and reads each field's `modelName`.
const voteFields = {
  congressional_vote_id: { modelName: "Vote" },
  categoryId: { modelName: "Vote" },
  chamberId: { modelName: "Vote" },
} as unknown as Prisma.VoteFieldRefs;

describe("SqlBuilder.unsafeBuildWhere", () => {
  const builder = new SqlBuilder({} as PrismaClient);

  test("builds an exact-match clause for a known field", () => {
    const where = builder.unsafeBuildWhere(voteFields, new Map([["categoryId", "5"]]));
    expect(where.sql).toBe("WHERE Vote.categoryId = ?");
    expect(where.values).toEqual(["5"]);
  });

  test("drops params whose key is not a known field", () => {
    const where = builder.unsafeBuildWhere(voteFields, new Map([["notAField", "boom"]]));
    expect(where.sql).toBe("");
    expect(where.values).toEqual([]);
  });

  test("emits a LIKE clause bound with %term% for the _LIKE branch", () => {
    // Regression lock: the bill-name filter silently produced no clause until the
    // `<field>_LIKE` branch was wired up. It must emit `Model.field LIKE ?` and
    // bind `%term%`.
    const where = builder.unsafeBuildWhere(
      voteFields,
      new Map([["congressional_vote_id_LIKE", "hr10"]]),
    );
    expect(where.sql).toBe("WHERE Vote.congressional_vote_id LIKE ?");
    expect(where.values).toEqual(["%hr10%"]);
  });

  test("combines exact and LIKE clauses with AND", () => {
    const where = builder.unsafeBuildWhere(
      voteFields,
      new Map([
        ["categoryId", "5"],
        ["congressional_vote_id_LIKE", "hr10"],
      ]),
    );
    expect(where.sql.startsWith("WHERE ")).toBe(true);
    expect(where.sql).toContain("Vote.categoryId = ?");
    expect(where.sql).toContain("Vote.congressional_vote_id LIKE ?");
    expect(where.sql).toContain(" AND ");
    expect(where.values).toHaveLength(2);
    expect(where.values).toEqual(expect.arrayContaining(["5", "%hr10%"]));
  });
});

describe("SqlBuilder.executeRawUnsafe", () => {
  test("the data and count queries reuse the same WHERE clause and bound values", async () => {
    const calls: unknown[][] = [];
    const fakeDb = {
      $queryRawUnsafe: vi.fn((...args: unknown[]) => {
        calls.push(args);
        // First call yields data rows, second yields the count row.
        return Promise.resolve(calls.length === 1 ? [{ id: 1 }] : [{ count: 1 }]);
      }),
    } as unknown as PrismaClient;

    const builder = new SqlBuilder(fakeDb);
    const spec: IQuerySpecification = {
      fields: voteFields,
      params: new Map([["congressional_vote_id_LIKE", "hr10"]]),
      select: "SELECT Vote.id",
      from: "FROM Vote",
      orderBy: "ORDER BY Vote.id ASC",
    };

    const result = await builder.executeRawUnsafe<{ id: number }>(spec);

    expect(calls).toHaveLength(2);
    // Everything after the SQL string is a bound value; both queries must bind
    // exactly the same values built from the shared WHERE clause.
    const dataValues = calls[0].slice(1);
    const countValues = calls[1].slice(1);
    expect(dataValues).toEqual(["%hr10%"]);
    expect(countValues).toEqual(dataValues);
    expect(String(calls[0][0])).toContain("Vote.congressional_vote_id LIKE ?");
    expect(String(calls[1][0])).toContain("Vote.congressional_vote_id LIKE ?");
    expect(result.results).toEqual([{ id: 1 }]);
    expect(result.count).toBe(1);
  });
});
