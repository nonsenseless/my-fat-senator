import type { BallotGroups, BallotView } from "~/shared/interfaces";

// Maps a `BallotChoiceType.slug` to its bucket in `BallotGroups`. Any slug not
// present here (unknown/unsupported choice) is intentionally dropped, matching
// the four views the vote-detail UI renders.
const SLUG_TO_GROUP: Record<string, keyof BallotGroups> = {
	yea: "yea",
	nay: "nay",
	not_voting: "notVoting",
	present: "present",
};

// Pure server-side bucketing of a vote's ballots by choice slug. Extracted from
// the `votes.$id` loader so the grouping logic can be unit-tested in isolation.
export function groupBallotsByChoice(ballots: BallotView[]): BallotGroups {
	const groups: BallotGroups = { yea: [], nay: [], notVoting: [], present: [] };
	for (const ballot of ballots) {
		const key = SLUG_TO_GROUP[ballot.choiceSlug];
		if (key) {
			groups[key].push(ballot);
		}
	}
	return groups;
}
