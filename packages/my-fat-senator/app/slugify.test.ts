import { Utilities } from "@my-fat-senator/lib/services/utlilities";

describe("Utilities.slugify", () => {
  test("lowercases and replaces every whitespace run with an underscore", () => {
    // Regression lock: multi-word names must not leave stray spaces. The old bug
    // replaced only the first space, producing "district_of columbia".
    expect(Utilities.slugify("District of Columbia")).toBe("district_of_columbia");
  });

  test("collapses consecutive whitespace and trims the ends", () => {
    expect(Utilities.slugify("  District   of  Columbia  ")).toBe("district_of_columbia");
  });

  test("is idempotent — re-slugifying an already-slugified value is unchanged", () => {
    const once = Utilities.slugify("Not Voting");
    expect(once).toBe("not_voting");
    expect(Utilities.slugify(once)).toBe("not_voting");
  });

  test("normalizes case for a single-word value", () => {
    expect(Utilities.slugify("YEA")).toBe("yea");
  });
});
