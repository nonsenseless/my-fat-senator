// React hook owning the shared ballot-canvas runtime:
//   * the requestAnimationFrame lifecycle — the current frame id is stored in a
//     ref, updated on every schedule, and canceled (plus a stop flag) on
//     cleanup, so unmounting/resizing never leaks an immortal loop;
//   * a 30fps throttle;
//   * the portrait image cache, with a bundled local fallback and onerror
//     handling;
//   * mouse tracking, circular hit-testing, and hover-selection state that only
//     calls setState when the hovered ballot actually changes.
//
// Per-frame simulation and background drawing are delegated to the consumer via
// stable `onTick`/`onDraw` callbacks so the same runtime drives both the tilting
// scale and the flat-floor piles.

import type { MutableRefObject, RefObject, MouseEvent as ReactMouseEvent } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { PORTRAIT_FALLBACK_SRC } from '~/shared/interfaces';

import { containsPoint, type SimBallot } from './physics';
import { renderToken } from './token-renderer';

const DEFAULT_FPS = 30;
// Far off-canvas so nothing is considered hovered before the first mouse move.
const OFFSCREEN = -1e9;

interface UseBallotCanvasArgs {
	canvasRef: RefObject<HTMLCanvasElement>;
	ballotsRef: MutableRefObject<SimBallot[]>;
	// Advance the simulation one frame (physics step, beam angle, etc.). No drawing.
	onTick: () => void;
	// Optional background draw (e.g. the beam) after clearing, before tokens.
	onDraw?: (ctx: CanvasRenderingContext2D) => void;
	fps?: number;
}

interface UseBallotCanvasResult {
	selectedBallot: SimBallot | null;
	canvasBoundsRef: MutableRefObject<DOMRect | null>;
	handleMouseMove: (event: ReactMouseEvent) => void;
	handleMouseLeave: () => void;
	loadImages: (ballots: SimBallot[]) => void;
}

const isDrawable = (img: HTMLImageElement | null | undefined): img is HTMLImageElement =>
	!!img && img.complete && img.naturalWidth > 0;

export function useBallotCanvas(args: UseBallotCanvasArgs): UseBallotCanvasResult {
	const { canvasRef, ballotsRef } = args;

	// Consumer callbacks kept in refs so the animation loop can run from a
	// once-only effect and still call the latest versions every frame.
	const onTickRef = useRef(args.onTick);
	onTickRef.current = args.onTick;
	const onDrawRef = useRef(args.onDraw);
	onDrawRef.current = args.onDraw;
	const fpsRef = useRef(args.fps ?? DEFAULT_FPS);
	fpsRef.current = args.fps ?? DEFAULT_FPS;

	// Animation loop bookkeeping.
	const rafIdRef = useRef(0);
	const stoppedRef = useRef(false);
	const lastFrameRef = useRef(0);

	// Image cache.
	const imagesRef = useRef<Map<number, HTMLImageElement>>(new Map());
	const fallbackRef = useRef<HTMLImageElement | null>(null);

	// Interaction.
	const mouseRef = useRef({ x: OFFSCREEN, y: OFFSCREEN });
	const canvasBoundsRef = useRef<DOMRect | null>(null);
	const selectedRef = useRef<SimBallot | null>(null);
	const [selectedBallot, setSelectedBallot] = useState<SimBallot | null>(null);

	const loadImages = useCallback((ballots: SimBallot[]) => {
		imagesRef.current.clear();
		if (!fallbackRef.current) {
			const fallback = new Image();
			fallback.src = PORTRAIT_FALLBACK_SRC;
			fallbackRef.current = fallback;
		}
		ballots.forEach(({ ballot }) => {
			const url = ballot.legislator.depiction?.imageUrl;
			if (!url) { return; }
			const id = ballot.legislator.id;
			const img = new Image();
			// On failure drop it from the cache so the render falls back cleanly.
			img.onerror = () => { imagesRef.current.delete(id); };
			img.src = url;
			imagesRef.current.set(id, img);
		});
	}, []);

	const handleMouseMove = useCallback((event: ReactMouseEvent) => {
		const canvas = event.currentTarget as HTMLCanvasElement;
		const bounds = canvas.getBoundingClientRect();
		canvasBoundsRef.current = bounds;
		mouseRef.current.x = event.clientX - bounds.left;
		mouseRef.current.y = event.clientY - bounds.top;
	}, []);

	const handleMouseLeave = useCallback(() => {
		mouseRef.current.x = OFFSCREEN;
		mouseRef.current.y = OFFSCREEN;
	}, []);

	// Single animation loop: started once on mount, canceled once on unmount.
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) { return; }
		const ctx = canvas.getContext('2d');
		if (!ctx) { return; }

		// Capture initial bounds so the popup positions correctly even before the
		// first mouse move.
		canvasBoundsRef.current = canvas.getBoundingClientRect();
		stoppedRef.current = false;

		const frame = (timestamp: number): void => {
			if (stoppedRef.current) { return; }

			// Nothing to draw until the canvas has real dimensions.
			if (ctx.canvas.width === 0 || ctx.canvas.height === 0) {
				rafIdRef.current = window.requestAnimationFrame(frame);
				return;
			}

			const fpsInterval = 1000 / fpsRef.current;
			const elapsed = timestamp - lastFrameRef.current;
			if (elapsed > fpsInterval) {
				lastFrameRef.current = timestamp - (elapsed % fpsInterval);

				onTickRef.current();

				ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
				onDrawRef.current?.(ctx);

				const { x: mx, y: my } = mouseRef.current;
				let hovered: SimBallot | null = null;
				ballotsRef.current.forEach((ballot) => {
					if (containsPoint(ballot, mx, my)) { hovered = ballot; }
					const cached = imagesRef.current.get(ballot.ballot.legislator.id);
					const image = isDrawable(cached) ? cached : (isDrawable(fallbackRef.current) ? fallbackRef.current : null);
					if (image) { renderToken(ctx, ballot, image); }
				});

				// Only re-render React when the hovered ballot actually changes.
				if (hovered !== selectedRef.current) {
					selectedRef.current = hovered;
					setSelectedBallot(hovered);
				}
			}

			rafIdRef.current = window.requestAnimationFrame(frame);
		};

		rafIdRef.current = window.requestAnimationFrame(frame);
		return () => {
			stoppedRef.current = true;
			window.cancelAnimationFrame(rafIdRef.current);
		};
		// Runs once; the loop reads onTick/onDraw/fps from refs every frame.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	return { selectedBallot, canvasBoundsRef, handleMouseMove, handleMouseLeave, loadImages };
}
