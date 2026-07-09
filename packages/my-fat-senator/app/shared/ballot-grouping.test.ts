import { groupBallotsByChoice } from "~/shared/ballot-grouping";
import type { BallotView } from "~/shared/interfaces";

// Only `choiceSlug` drives bucketing, so build minimal stand-ins.
const ballot = (choiceSlug: string): BallotView => ({ choiceSlug }) as BallotView;

describe("groupBallotsByChoice", () => {
  test("buckets ballots into yea / nay / notVoting / present by choice slug", () => {
    const groups = groupBallotsByChoice([
      ballot("yea"),
      ballot("yea"),
      ballot("nay"),
      ballot("not_voting"),
      ballot("present"),
    ]);
    expect(groups.yea).toHaveLength(2);
    expect(groups.nay).toHaveLength(1);
    expect(groups.notVoting).toHaveLength(1);
    expect(groups.present).toHaveLength(1);
  });

  test("maps the 'not_voting' slug to the notVoting bucket", () => {
    const groups = groupBallotsByChoice([ballot("not_voting")]);
    expect(groups.notVoting.map((b) => b.choiceSlug)).toEqual(["not_voting"]);
    expect(groups.yea).toEqual([]);
  });

  test("drops ballots with an unknown choice slug", () => {
    const groups = groupBallotsByChoice([ballot("yea"), ballot("speaker"), ballot("")]);
    expect(groups.yea).toHaveLength(1);
    expect(groups.nay).toEqual([]);
    expect(groups.notVoting).toEqual([]);
    expect(groups.present).toEqual([]);
  });

  test("returns empty buckets for an empty ballot list", () => {
    expect(groupBallotsByChoice([])).toEqual({ yea: [], nay: [], notVoting: [], present: [] });
  });
});
