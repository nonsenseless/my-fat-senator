// Pure physics engine shared by the two ballot canvases (the tilting nay/yea
// scale and the not-voting/present piles). No React, no canvas, no mutation of
// loader data: simulation state is created by *copying* from the view models at
// configure time. Each `SimBallot` holds its own mutable position/velocity plus
// an immutable reference back to the source `BallotView`.

import type { BallotView } from '~/shared/interfaces';

export interface SimBallot {
	x: number;
	y: number;
	vx: number;
	vy: number;
	radius: number;
	landed: boolean;
	// Present only for the split-beam (scale) simulation.
	side?: 'nay' | 'yea';
	// Immutable reference to the source view model — never mutated.
	ballot: BallotView;
}

const MIN_RADIUS = 5;
const RADIUS_SCALE = 0.55;

// Largest radius a ballot may take. The pile spans the full width; the scale
// splits the width in half (nay | yea) so each ball gets half the room.
export const pileMaxRadius = (width: number, height: number): number =>
	Math.min(width, height) * RADIUS_SCALE;
export const scaleMaxRadius = (width: number, height: number): number =>
	Math.min(width / 2, height) * RADIUS_SCALE;

export function radiusFor(population: number, totalPopulation: number, maxRadius: number): number {
	const factor = totalPopulation > 0 ? population / totalPopulation : 0;
	return MIN_RADIUS + factor * (maxRadius - MIN_RADIUS);
}

// Plain edge helpers (previously bound methods on the ballot objects).
export const bottomEdge = (b: SimBallot): number => b.y + b.radius;
export const topEdge = (b: SimBallot): number => b.y - b.radius;
export const leftEdge = (b: SimBallot): number => b.x - b.radius;
export const rightEdge = (b: SimBallot): number => b.x + b.radius;

// Circular hit-test: is the point within the ballot's circle?
export const containsPoint = (b: SimBallot, x: number, y: number): boolean =>
	Math.hypot(b.x - x, b.y - y) <= b.radius;

// Seeds a ballot at the top of the canvas with a random x within [left, right]
// and all velocities zeroed. Used by both configure functions.
function seed(sim: SimBallot, left: number, right: number): SimBallot {
	const span = right - left - 2 * sim.radius;
	sim.x = left + sim.radius + (span > 0 ? Math.random() * span : 0);
	sim.y = sim.radius;
	sim.vx = 0;
	sim.vy = 0;
	sim.landed = false;
	return sim;
}

// Configure + seed the flat-floor pile simulation.
export function configurePileBallots(
	views: BallotView[],
	totalPopulation: number,
	width: number,
	height: number
): SimBallot[] {
	const maxRadius = pileMaxRadius(width, height);
	return views.map((view) => {
		const radius = radiusFor(view.statePopulation, totalPopulation, maxRadius);
		return seed({ x: 0, y: 0, vx: 0, vy: 0, radius, landed: false, ballot: view }, 0, width);
	});
}

// Configure + seed the split-beam (scale) simulation: nay ballots fall onto the
// left half, yea ballots onto the right half.
export function configureScaleBallots(
	nayViews: BallotView[],
	yeaViews: BallotView[],
	totalPopulation: number,
	width: number,
	height: number
): SimBallot[] {
	const maxRadius = scaleMaxRadius(width, height);
	const halfWidth = width / 2;
	const make = (view: BallotView, side: 'nay' | 'yea'): SimBallot => {
		const radius = radiusFor(view.statePopulation, totalPopulation, maxRadius);
		const left = side === 'nay' ? 0 : halfWidth;
		const right = side === 'nay' ? halfWidth : width;
		return seed({ x: 0, y: 0, vx: 0, vy: 0, radius, landed: false, side, ballot: view }, left, right);
	};
	return [
		...nayViews.map((v) => make(v, 'nay')),
		...yeaViews.map((v) => make(v, 'yea')),
	];
}

// Recomputes radii in place when the canvas resizes, keeping positions.
export function updateRadii(ballots: SimBallot[], totalPopulation: number, maxRadius: number): void {
	ballots.forEach((b) => {
		b.radius = radiusFor(b.ballot.statePopulation, totalPopulation, maxRadius);
	});
}

export interface PhysicsStepConfig {
	// The floor height at a given x. Flat for the pile; the tilting beam surface
	// for the scale (injected so the pile and scale share one collision step).
	floorAtX: (x: number) => number;
	// Horizontal bounds for a ballot (full width for the pile; the ballot's half
	// of the beam for the scale).
	boundsForBallot: (ballot: SimBallot) => { left: number; right: number };
	gravity?: number;
}

// Builds the shared pairwise-collision + gravity step over `ballots`.
export function createPhysicsStep(ballots: SimBallot[], config: PhysicsStepConfig): () => void {
	const gravity = config.gravity ?? 1;
	const velocityScalingFactor = 0.1;
	const buffer = 2;

	return function step(): void {
		ballots.forEach((a, idx) => {
			if (a.landed) { return; }

			let dy = gravity;
			let dx = 0;

			ballots.forEach((b, jdx) => {
				if (idx === jdx) { return; }
				const dist = Math.hypot(a.x - b.x, a.y - b.y);
				const minDist = a.radius + b.radius + buffer;
				if (dist < minDist && dist > 0) {
					const angle = Math.atan2(a.y - b.y, a.x - b.x);
					const force = (minDist - dist) * 0.5;
					dx += Math.cos(angle) * force;
					dy += Math.sin(angle) * force;
				}
			});

			a.vx = (a.vx + dx * 0.1) * 0.95;
			a.vy = (a.vy + dy * 0.1) * 0.95;

			const floor = config.floorAtX(a.x);
			if (bottomEdge(a) + a.vy > floor) {
				a.y = floor - a.radius;
				a.vy = Math.max(-1, a.vy * -0.3);
				if (Math.abs(a.vy) < 0.5) {
					a.vy = 0;
					a.vx = 0;
					a.landed = true;
				}
			} else {
				a.vy += dy * velocityScalingFactor;
				a.y += a.vy;
			}

			const { left, right } = config.boundsForBallot(a);
			if (leftEdge(a) < left) { a.x = left + a.radius; }
			if (rightEdge(a) > right) { a.x = right - a.radius; }
			a.x += dx * velocityScalingFactor;

			if (Math.abs(a.vx) < 0.1) { a.vx = 0; }
			if (Math.abs(a.vy) < 0.1) { a.vy = 0; }
		});

		// Re-pin landed ballots to the current floor surface (matters for the
		// scale, whose beam tilts; a no-op for the pile's flat floor).
		ballots.forEach((a) => {
			if (a.landed) { a.y = config.floorAtX(a.x) - a.radius; }
		});
	};
}
