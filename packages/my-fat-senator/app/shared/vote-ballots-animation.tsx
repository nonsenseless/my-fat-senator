import React, { useCallback, useEffect, useRef } from 'react';

import type { BallotView } from '~/shared/interfaces';

import { configurePileBallots, createPhysicsStep, type SimBallot } from './ballot-canvas/physics';
import { formatLabel } from './ballot-canvas/token-renderer';
import { useBallotCanvas } from './ballot-canvas/use-ballot-canvas';
import { BallotPopup } from './ballot-popup';

interface VoteBallotsAnimationProps {
	ballotChoiceType: string;
	ballots: BallotView[];
	totalPopulation: number;
	width: number;
	height: number;
}

export const VoteBallotsAnimation: React.FC<VoteBallotsAnimationProps> = (props) => {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const ballotsRef = useRef<SimBallot[]>([]);
	const physicsStepRef = useRef<(() => void) | undefined>(undefined);

	const onTick = useCallback(() => { physicsStepRef.current?.(); }, []);

	const { selectedBallot, canvasBoundsRef, handleMouseMove, handleMouseLeave, loadImages } =
		useBallotCanvas({ canvasRef, ballotsRef, onTick });

	// (Re)configure the flat-floor pile whenever data or canvas size changes.
	useEffect(() => {
		const configured = configurePileBallots(props.ballots, props.totalPopulation, props.width, props.height);
		ballotsRef.current = configured;
		physicsStepRef.current = createPhysicsStep(configured, {
			floorAtX: () => props.height,
			boundsForBallot: () => ({ left: 0, right: props.width }),
		});
		loadImages(configured);
	}, [props.ballots, props.totalPopulation, props.width, props.height, loadImages]);

	return (
		<div className="relative flex flex-col items-center">
			<h3 className="text-sm font-semibold uppercase tracking-wide">
				{formatLabel(props.ballotChoiceType)}
			</h3>
			<canvas
				ref={canvasRef}
				width={props.width}
				height={props.height}
				onMouseMove={handleMouseMove}
				onMouseLeave={handleMouseLeave}
			/>
			{selectedBallot ? (
				<BallotPopup
					ballot={selectedBallot.ballot}
					totalPopulation={props.totalPopulation}
					viewportX={(canvasBoundsRef.current?.left ?? 0) + selectedBallot.x}
					viewportY={(canvasBoundsRef.current?.top ?? 0) + selectedBallot.y}
				/>
			) : null}
		</div>
	);
};
