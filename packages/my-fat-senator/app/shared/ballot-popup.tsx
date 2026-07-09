import React from 'react';

import { PORTRAIT_FALLBACK_SRC, type BallotView } from '~/shared/interfaces';

interface BallotPopupProps {
	ballot: BallotView;
	totalPopulation: number;
	viewportX: number;
	viewportY: number;
}

const POPUP_WIDTH = 384; // matches the `w-96` card
const ESTIMATED_HEIGHT = 160;
const MARGIN = 8;

export const BallotPopup: React.FC<BallotPopupProps> = (props) => {
	const { legislator, statePopulation } = props.ballot;
	const populationShare =
		props.totalPopulation > 0 ? (statePopulation / props.totalPopulation) * 100 : 0;

	// Clamp to the viewport so the popup never renders off-screen.
	const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : POPUP_WIDTH + 2 * MARGIN;
	const viewportHeight =
		typeof window !== 'undefined' ? window.innerHeight : ESTIMATED_HEIGHT + 2 * MARGIN;
	const left = Math.max(MARGIN, Math.min(props.viewportX, viewportWidth - POPUP_WIDTH - MARGIN));
	const top = Math.max(MARGIN, Math.min(props.viewportY, viewportHeight - ESTIMATED_HEIGHT - MARGIN));

	return (
		<div style={{ position: 'fixed', left: `${left}px`, top: `${top}px`, zIndex: 50 }}>
			<div className="card card-side w-96 bg-base-100 shadow-xl ballot-popup">
				<figure className="h-[100px] w-[100px]">
					<img
						className="h-full w-full"
						src={legislator.depiction?.imageUrl ?? PORTRAIT_FALLBACK_SRC}
						alt={`Portrait of ${legislator.lastName ?? legislator.displayName}`}
					/>
				</figure>
				<div className="card-body pb-[10px] pt-[10px]">
					<h2 className="card-title">
						{legislator.displayName} ({legislator.party.slug.toUpperCase()}-{legislator.state.shortName})
					</h2>
					<dl>
						<dt>State Population</dt>
						<dd>{statePopulation.toLocaleString('en-US')}</dd>
						<dt>Population Share</dt>
						<dd>{populationShare.toFixed(1)}%</dd>
					</dl>
				</div>
			</div>
		</div>
	);
};
