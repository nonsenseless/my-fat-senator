// UI-only view models for the vote-detail ballot views. These are shaped by the
// `votes.$id` loader's server-side selection/grouping, not by Prisma directly —
// only the fields the UI actually renders are carried over the wire.

// Local (bundled) placeholder used whenever a legislator portrait is missing or
// fails to load. Lives in `public/images/`.
export const PORTRAIT_FALLBACK_SRC = '/images/portrait-fallback.svg';

export interface LegislatorView {
	id: number;
	displayName: string;
	lastName: string | null;
	party: { slug: string };
	state: { id: number; shortName: string };
	depiction: { imageUrl: string } | null;
}

export interface BallotView {
	legislator: LegislatorView;
	// `BallotChoiceType.slug` — e.g. 'yea', 'nay', 'not_voting', 'present'.
	choiceSlug: string;
	// Population of the legislator's state for the relevant census (0 if unknown).
	statePopulation: number;
}

export interface BallotGroups {
	nay: BallotView[];
	yea: BallotView[];
	notVoting: BallotView[];
	present: BallotView[];
}
