import React, { useCallback, useEffect, useRef } from 'react';

import type { BallotView } from '~/shared/interfaces';

import { configureScaleBallots, createPhysicsStep, scaleMaxRadius, updateRadii, type SimBallot } from './ballot-canvas/physics';
import { useBallotCanvas } from './ballot-canvas/use-ballot-canvas';
import { BallotPopup } from './ballot-popup';

interface NayYeaScaleProps {
	nayBallots: BallotView[];
	yeaBallots: BallotView[];
	height: number;
	totalPopulation: number;
	maxTiltDegrees?: number;
}

const BEAM_Y_RATIO = 0.85;
const PLANK_HEIGHT = 10;
const FULCRUM_WIDTH = 30;
const FULCRUM_HEIGHT = 20;
const PEDESTAL_WIDTH = 10;
const PEDESTAL_HEIGHT = 10;

export const NayYeaScale: React.FC<NayYeaScaleProps> = (props) => {
	// Always-current mirrors of props, readable inside stable callbacks.
	const heightRef = useRef(props.height);
	heightRef.current = props.height;
	const totalPopulationRef = useRef(props.totalPopulation);
	totalPopulationRef.current = props.totalPopulation;
	const maxTiltDegreesRef = useRef(props.maxTiltDegrees ?? 30);
	maxTiltDegreesRef.current = props.maxTiltDegrees ?? 30;
	const nayBallotsRef = useRef(props.nayBallots);
	nayBallotsRef.current = props.nayBallots;
	const yeaBallotsRef = useRef(props.yeaBallots);
	yeaBallotsRef.current = props.yeaBallots;

	// DOM refs
	const containerRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);

	// Dimension refs — written by the ResizeObserver, read by render callbacks.
	const canvasWidthRef = useRef(0);
	const pivotXRef = useRef(0);

	// Simulation refs
	const ballotsRef = useRef<SimBallot[]>([]);
	const physicsStepRef = useRef<(() => void) | undefined>(undefined);
	const beamAngleRef = useRef(0);
	const targetAngleRef = useRef(0);

	// Stable — reads pivot/angle from refs so it always reflects the latest state.
	const beamYAtX = useCallback((x: number): number => {
		const pivotY = heightRef.current * BEAM_Y_RATIO;
		return pivotY + (x - pivotXRef.current) * Math.tan(beamAngleRef.current);
	}, []);

	// Stable — reads landed ballots' population weight from refs.
	const updateTargetAngle = useCallback(() => {
		let nayWeight = 0;
		let yeaWeight = 0;
		ballotsRef.current.forEach((b) => {
			if (!b.landed) { return; }
			const pop = b.ballot.statePopulation;
			if (b.side === 'nay') { nayWeight += pop; }
			else { yeaWeight += pop; }
		});
		const totalWeight = nayWeight + yeaWeight;
		if (totalWeight === 0) {
			targetAngleRef.current = 0;
			return;
		}
		const weightDiff = (yeaWeight - nayWeight) / totalWeight;
		const maxTiltRadians = (maxTiltDegreesRef.current * Math.PI) / 180;
		targetAngleRef.current = weightDiff * maxTiltRadians;
	}, []);

	// Per-frame simulation: ease the beam toward its target tilt, step physics,
	// then recompute the target from the newly-landed ballots.
	const onTick = useCallback(() => {
		beamAngleRef.current += (targetAngleRef.current - beamAngleRef.current) * 0.05;
		physicsStepRef.current?.();
		updateTargetAngle();
	}, [updateTargetAngle]);

	// Background draw: the beam, fulcrum, pedestal, and nay/yea divider.
	const renderBeam = useCallback((ctx: CanvasRenderingContext2D) => {
		const angle = beamAngleRef.current;
		const pX = pivotXRef.current;
		const pY = heightRef.current * BEAM_Y_RATIO;
		const cW = canvasWidthRef.current;

		// Dividing line between Nay and Yea
		ctx.save();
		ctx.strokeStyle = 'rgba(0,0,0,0.15)';
		ctx.lineWidth = 1;
		ctx.setLineDash([4, 4]);
		ctx.beginPath();
		ctx.moveTo(pX, 0);
		ctx.lineTo(pX, pY);
		ctx.stroke();
		ctx.setLineDash([]);
		ctx.restore();

		// Plank
		ctx.save();
		ctx.translate(pX, pY);
		ctx.rotate(angle);
		ctx.fillStyle = '#8B6914';
		ctx.fillRect(-cW / 2, -PLANK_HEIGHT / 2, cW, PLANK_HEIGHT);
		ctx.restore();

		// Fulcrum triangle
		ctx.beginPath();
		ctx.moveTo(pX, pY + PLANK_HEIGHT / 2);
		ctx.lineTo(pX - FULCRUM_WIDTH / 2, pY + PLANK_HEIGHT / 2 + FULCRUM_HEIGHT);
		ctx.lineTo(pX + FULCRUM_WIDTH / 2, pY + PLANK_HEIGHT / 2 + FULCRUM_HEIGHT);
		ctx.closePath();
		ctx.fillStyle = '#5C4A1E';
		ctx.fill();

		// Pedestal
		ctx.fillStyle = '#5C4A1E';
		ctx.fillRect(
			pX - PEDESTAL_WIDTH / 2,
			pY + PLANK_HEIGHT / 2 + FULCRUM_HEIGHT,
			PEDESTAL_WIDTH,
			PEDESTAL_HEIGHT
		);
	}, []);

	const { selectedBallot, canvasBoundsRef, handleMouseMove, handleMouseLeave, loadImages } =
		useBallotCanvas({ canvasRef, ballotsRef, onTick, onDraw: renderBeam });

	// Configure + seed the whole simulation from current props/dimensions.
	const seedSimulation = useCallback(() => {
		const configured = configureScaleBallots(
			nayBallotsRef.current,
			yeaBallotsRef.current,
			totalPopulationRef.current,
			canvasWidthRef.current,
			heightRef.current
		);
		ballotsRef.current = configured;
		beamAngleRef.current = 0;
		targetAngleRef.current = 0;
		physicsStepRef.current = createPhysicsStep(configured, {
			floorAtX: beamYAtX,
			boundsForBallot: (b) => {
				const half = canvasWidthRef.current / 2;
				return b.side === 'nay'
					? { left: 0, right: half }
					: { left: half, right: canvasWidthRef.current };
			},
		});
		loadImages(configured);
	}, [beamYAtX, loadImages, ballotsRef]);

	// ResizeObserver: seed on first measurement; afterwards keep positions and
	// only rescale radii (the physics step reads width/pivot from refs live).
	useEffect(() => {
		const container = containerRef.current;
		const canvas = canvasRef.current;
		if (!container || !canvas) { return; }

		const observer = new ResizeObserver((entries) => {
			const newWidth = Math.floor(entries[0].contentRect.width);
			if (newWidth === 0) { return; }

			const prevWidth = canvasWidthRef.current;
			canvasWidthRef.current = newWidth;
			pivotXRef.current = newWidth / 2;
			canvas.width = newWidth;

			if (prevWidth === 0) {
				seedSimulation();
			} else {
				updateRadii(ballotsRef.current, totalPopulationRef.current, scaleMaxRadius(newWidth, heightRef.current));
			}
		});

		observer.observe(container);
		return () => { observer.disconnect(); };
	}, [seedSimulation, ballotsRef]);

	// Re-seed when the ballot data, population, or height changes.
	useEffect(() => {
		if (canvasWidthRef.current === 0) { return; }
		seedSimulation();
	}, [props.nayBallots, props.yeaBallots, props.totalPopulation, props.height, seedSimulation]);

	return (
		<div ref={containerRef} className="relative flex flex-1 flex-col">
			<div className="flex w-full">
				<h3 className="flex-1 text-center text-sm font-semibold uppercase tracking-wide">Nay</h3>
				<h3 className="flex-1 text-center text-sm font-semibold uppercase tracking-wide">Yea</h3>
			</div>
			<canvas
				ref={canvasRef}
				height={props.height}
				style={{ display: 'block', width: '100%' }}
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
