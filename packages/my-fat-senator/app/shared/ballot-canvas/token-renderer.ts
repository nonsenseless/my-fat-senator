// Shared canvas drawing helpers for ballot tokens plus the label formatter used
// across the ballot views.

import type { SimBallot } from './physics';

// 'not_voting' -> 'Not Voting', 'nay' -> 'Nay'.
export function formatLabel(slug: string): string {
	return slug
		.split(/[-_]/)
		.map((w) => w.charAt(0).toUpperCase() + w.slice(1))
		.join(' ');
}

// Draws a legislator portrait clipped to the ballot's circle.
export function renderToken(
	ctx: CanvasRenderingContext2D,
	ballot: SimBallot,
	image: HTMLImageElement
): void {
	const dx = ballot.x - ballot.radius;
	const dy = ballot.y - ballot.radius;
	ctx.save();
	ctx.beginPath();
	ctx.arc(ballot.x, ballot.y, ballot.radius, 0, Math.PI * 2, true);
	ctx.closePath();
	ctx.clip();
	ctx.drawImage(image, dx, dy, ballot.radius * 2, ballot.radius * 2);
	ctx.restore();
}
