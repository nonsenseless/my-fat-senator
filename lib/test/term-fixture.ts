// A small congress-legislators extract covering the cases import-terms must
// handle, and helpers to lay it out on disk the way the importer expects.
import * as fs from 'node:fs';
import * as path from 'node:path';

import { IBallot, IVote, IVoteType } from '../interfaces';
import { IUpstreamPerson, IUpstreamTerm } from '../services/term-import';

/** Sessions with vote files in the fixture's vote directory. */
export const FIXTURE_SESSIONS = [
	{ congress: 112, year: 2012 },
	{ congress: 117, year: 2022 },
	{ congress: 118, year: 2024 },
];

const sen = (term: Omit<IUpstreamTerm, 'type'>): IUpstreamTerm => ({ type: 'sen', ...term });

const person = (bioguide: string, lis: string | undefined, last: string, terms: IUpstreamTerm[]): IUpstreamPerson => ({
	id: { bioguide, ...(lis ? { lis } : {}) },
	name: { first: last, last, official_full: `${last} Fixture` },
	terms,
});

/** Resigned from NV-1 in May 2012: upstream carries the real departure date. */
export const RESIGNED = person('F000001', 'S901', 'Resigned', [
	sen({ start: '2007-01-04', end: '2012-05-03', state: 'NV', class: 1, party: 'Republican' }),
]);

/** Appointed to Resigned's seat mid-term. */
export const APPOINTEE = person('F000002', 'S902', 'Appointee', [
	sen({ start: '2012-05-09', end: '2013-01-03', state: 'NV', class: 1, party: 'Republican' }),
]);

/** Held CO-2 twice, with someone else in between. */
export const TWO_STINTS = person('F000003', 'S903', 'Twostints', [
	sen({ start: '2007-01-04', end: '2013-01-03', state: 'CO', class: 2, party: 'Democrat' }),
	sen({ start: '2019-01-03', end: '2025-01-03', state: 'CO', class: 2, party: 'Democrat' }),
]);

/** Held CO-2 between Twostints' stints, outside every fixture session. */
export const BETWEEN_STINTS = person('F000004', 'S904', 'Between', [
	sen({ start: '2013-01-03', end: '2019-01-03', state: 'CO', class: 2, party: 'Republican' }),
]);

/** Left the Democrats for independence mid-term. */
export const SWITCHER = person('F000005', 'S905', 'Switcher', [
	sen({
		start: '2019-01-03',
		end: '2025-01-03',
		state: 'AZ',
		class: 1,
		party: 'Independent',
		party_affiliations: [
			{ start: '2019-01-03', end: '2022-12-08', party: 'Democrat' },
			{ start: '2022-12-09', end: '2025-01-03', party: 'Independent' },
		],
	}),
]);

/** A party the mapping table does not know: fails alone. */
export const WHIG = person('F000006', 'S906', 'Whig', [
	sen({ start: '2021-01-03', end: '2027-01-03', state: 'KY', class: 3, party: 'Whig' }),
]);

/** A House member only: no Senate term, so never imported. */
export const REPRESENTATIVE = person('F000007', undefined, 'Representative', [
	{ type: 'rep', start: '2021-01-03', end: '2023-01-03', state: 'KY', party: 'Republican' },
]);

/** Served long before every fixture session. */
export const RETIRED = person('F000008', 'S908', 'Retired', [
	sen({ start: '1981-01-03', end: '1987-01-03', state: 'KY', class: 2, party: 'Democrat' }),
]);

export const FIXTURE_PEOPLE = [RESIGNED, APPOINTEE, TWO_STINTS, BETWEEN_STINTS, SWITCHER, WHIG, REPRESENTATIVE, RETIRED];

/**
 * Writes the extract as the two upstream files under `<root>/terms`, and the
 * fixture sessions as empty vote directories under `<root>/votes`.
 */
export const writeFixture = (root: string, people = FIXTURE_PEOPLE) => {
	const termDirectory = path.join(root, 'terms');
	const voteDirectory = path.join(root, 'votes');
	fs.mkdirSync(termDirectory, { recursive: true });
	fs.writeFileSync(path.join(termDirectory, 'legislators-current.json'), JSON.stringify(people.slice(0, 1)));
	fs.writeFileSync(path.join(termDirectory, 'legislators-historical.json'), JSON.stringify(people.slice(1)));
	for (const { congress, year } of FIXTURE_SESSIONS) {
		fs.mkdirSync(path.join(voteDirectory, String(congress), 'votes', String(year)), { recursive: true });
	}
	return { termDirectory, voteDirectory };
};

/** A ballot as a Senate vote file writes it. */
export const ballotFor = (who: IUpstreamPerson, party: string, state: string): IBallot => ({
		id: who.id.lis as string,
		display_name: `${who.name.last} (${party}-${state})`,
		first_name: who.name.first,
		last_name: who.name.last,
		party,
		state,
		vote: IVoteType.YEA,
	});

/** A Senate vote record on `date` (ISO with offset) carrying `ballots`, all yea. */
export const voteRecord = (voteId: string, date: string, ballots: IBallot[]): IVote => {
	const year = Number(date.slice(0, 4));
	const session = FIXTURE_SESSIONS.find((fixture) => fixture.year === year) ?? { congress: 0, year };
	return {
		category: 'passage',
		chamber: 's',
		congress: session.congress,
		date,
		number: 1,
		question: 'On Passage',
		requires: '1/2',
		result: 'Passed',
		result_text: 'Passed',
		session: String(year),
		source_url: `https://example.test/${voteId}`,
		type: 'On Passage of the Bill',
		updated_at: date,
		vote_id: voteId,
		votes: { [IVoteType.NOT_VOTING]: [], [IVoteType.PRESENT]: [], [IVoteType.NAY]: [], [IVoteType.YEA]: ballots },
		ballots,
	};
};
