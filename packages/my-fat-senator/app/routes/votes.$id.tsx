import { TermService } from "@my-fat-senator/lib/models/term";
import { prisma } from "@my-fat-senator/lib/prisma/db.server";
import { json, LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { useState } from "react";

import { groupBallotsByChoice } from "~/shared/ballot-grouping";
import type { BallotGroups, BallotView } from "~/shared/interfaces";
import { Card, CardWidth } from "~/shared/layout/card";
import { VoteBallots } from "~/shared/vote-ballots";

export const meta: MetaFunction = () => [{ title: "Votes" }];

export const loader = async ({ params, request }: LoaderFunctionArgs) => {
	const url = new URL(request.url);
	const name = url.searchParams.get("name");
	// The `name` query param looks a vote up by its congressional id; otherwise
	// fall back to the numeric route id.
	const where = name
		? { congressional_vote_id: name }
		: { id: parseInt(params.id as string, 10) };

	const vote = await prisma.vote.findFirst({
		where,
		select: {
			sourceUrl: true,
			congressional_vote_id: true,
			updatedAt: true,
			votedAt: true,
			category: { select: { name: true } },
			chamber: { select: { name: true } },
			congressionalSession: {
				select: {
					name: true,
					census: { select: { id: true } },
				},
			},
			requiresType: { select: { name: true } },
			resultType: { select: { name: true } },
			voteType: { select: { name: true } },
			ballots: {
				select: {
					legislator: {
						select: {
							id: true,
							displayName: true,
							lastName: true,
							depiction: { select: { imageUrl: true } },
						},
					},
					ballotChoiceType: { select: { slug: true } },
				},
			},
		},
	});

	if (!vote) {
		throw new Response("Not Found", { status: 404 });
	}

	// Only the fields the vote-detail card renders (Remix has already been told to
	// serialize `updatedAt` as a string via `updatedAtFormatted`).
	const voteDetail = {
		sourceUrl: vote.sourceUrl,
		updatedAtFormatted: new Date(vote.updatedAt).toLocaleDateString("en-US", {
			year: "numeric",
			month: "long",
			day: "numeric",
		}),
		categoryName: vote.category.name,
		chamberName: vote.chamber.name,
		congressionalSessionName: vote.congressionalSession.name,
		congressionalVoteId: vote.congressional_vote_id,
		requiresTypeName: vote.requiresType.name,
		resultTypeName: vote.resultType.name,
		voteTypeName: vote.voteType.name,
	};

	const emptyGroups: BallotGroups = { nay: [], yea: [], notVoting: [], present: [] };

	if (!vote.congressionalSession.census) {
		return json({
			vote: voteDetail,
			ballotGroups: emptyGroups,
			totalPopulation: 0,
			censusAvailable: false,
		});
	}

	const stateCensusData = await prisma.stateCensus.findMany({
		where: { censusId: vote.congressionalSession.census.id },
		select: { stateId: true, population: true },
	});
	const totalPopulation = stateCensusData.reduce((sum, s) => sum + s.population, 0);
	const populationByState = new Map(stateCensusData.map((s) => [s.stateId, s.population]));

	// Party and state come from the term each legislator held on the vote's date.
	// import-votes guarantees every ballot has one, so a gap is a data error.
	if (!vote.votedAt) {
		throw new Error(`Vote ${vote.congressional_vote_id} has no votedAt; re-run import-votes.`);
	}
	const terms = await new TermService(prisma).termsOn(
		vote.ballots.map((ballot) => ballot.legislator.id),
		vote.votedAt,
	);

	const toView = (ballot: (typeof vote.ballots)[number]): BallotView => {
		const term = terms.get(ballot.legislator.id);
		if (!term) {
			throw new Error(
				`No term covers legislator ${ballot.legislator.id} on vote ${vote.congressional_vote_id}.`,
			);
		}
		return {
			legislator: {
				id: ballot.legislator.id,
				displayName: ballot.legislator.displayName,
				lastName: ballot.legislator.lastName,
				party: { slug: term.party.slug },
				state: { id: term.state.id, shortName: term.state.shortName },
				depiction: ballot.legislator.depiction
					? { imageUrl: ballot.legislator.depiction.imageUrl }
					: null,
			},
			choiceSlug: ballot.ballotChoiceType.slug,
			statePopulation: populationByState.get(term.state.id) ?? 0,
		};
	};

	const ballotGroups: BallotGroups = groupBallotsByChoice(vote.ballots.map(toView));

	return json({ vote: voteDetail, ballotGroups, totalPopulation, censusAvailable: true });
};

export default function VoteDetail() {
	const { vote, ballotGroups, totalPopulation, censusAvailable } = useLoaderData<typeof loader>();
	const [showAsList, setShowAsList] = useState(false);

	return (
		<div className="grid grid-cols-5 gap-3">
			<Card
				className="overflow-auto"
				title={`${vote.congressionalVoteId} - ${vote.chamberName} - ${vote.congressionalSessionName}`}
				width={CardWidth.Full}>
				<dl className='prose-sm'>
					<hr />
					<div className="form-control">
						<label className="label cursor-pointer">
							<span className="label-text">Show as List</span>
							<input type="checkbox" className="toggle toggle-primary" data-test="show-as-list" checked={showAsList} onChange={(e) => setShowAsList(e.target.checked)} />
						</label>
					</div>
					<hr/>
					<dt><a href={vote.sourceUrl}>Source</a></dt>
					<dt>Type</dt>
					<dd>{vote.voteTypeName}</dd>
					<dt>Requires</dt>
					<dd>{vote.requiresTypeName}</dd>
					<dt>Result</dt>
					<dd>{vote.resultTypeName}</dd>
					<dt>Congressional Vote Id</dt>
					<dd>{vote.congressionalVoteId}</dd>
					<dt>Last Updated</dt>
					<dd>{vote.updatedAtFormatted}</dd>
				</dl>
			</Card>
			<Card
				className="col-span-4 overflow-auto"
				width={CardWidth.Full}>
				<div className="ballots w-full h-[600px]">
					{censusAvailable ? (
						<VoteBallots
							format={showAsList ? 'list' : 'scale'}
							ballotGroups={ballotGroups}
							totalPopulation={totalPopulation}
						/>
					) : (
						<div className="flex h-full items-center justify-center text-center text-sm opacity-70">
							<p>Census data is unavailable for this vote, so the population-weighted view cannot be rendered.</p>
						</div>
					)}
				</div>
			</Card>
		</div>
	);
}
