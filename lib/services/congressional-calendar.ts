/**
 * Calendar arithmetic for congresses, sessions and terms. Every date here is a
 * calendar day stored as UTC midnight, and every comparison is by day.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;

/** The 1st Congress convened in 1789; each congress spans two calendar years. */
const FIRST_CONGRESS_YEAR = 1789;
const YEARS_PER_CONGRESS = 2;

/** Sessions and terms turn over at noon on January 3 (20th Amendment). */
const TURNOVER_MONTH = 0;
const TURNOVER_DAY = 3;

/** Votes, terms and sessions are dated on the Capitol's clock. */
const CAPITOL_TIME_ZONE = 'America/New_York';

/** Parses a `YYYY-MM-DD` calendar date to UTC midnight. */
export const parseDay = (value: string): Date => {
	const day = new Date(`${value}T00:00:00Z`);
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(day.getTime())) {
		throw new Error(`Not a YYYY-MM-DD date: "${value}"`);
	}
	return day;
};

export const addDays = (day: Date, days: number): Date => new Date(day.getTime() + days * DAY_MS);

const capitolDateFormat = new Intl.DateTimeFormat('en-CA', {
	timeZone: CAPITOL_TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
});

/** The calendar day in Washington on which `instant` falls, as UTC midnight. */
export const capitolDay = (instant: Date): Date => parseDay(capitolDateFormat.format(instant));

/** The congress a calendar-year session belongs to: 2012 is the 112th, 2013 the 113th. */
export const congressForYear = (year: number): number =>
	Math.floor((year - FIRST_CONGRESS_YEAR) / YEARS_PER_CONGRESS) + 1;

/**
 * A calendar-year session runs from January 3 of its year to January 3 of the
 * next, so a vote on January 1 belongs to the previous year's session.
 */
export const sessionDates = (year: number): { startDate: Date; endDate: Date } => ({
	startDate: new Date(Date.UTC(year, TURNOVER_MONTH, TURNOVER_DAY)),
	endDate: new Date(Date.UTC(year + 1, TURNOVER_MONTH, TURNOVER_DAY)),
});

/** A session's year, from its `name`/`slug` (e.g. "2012"). */
export const sessionYear = (name: string): number => {
	const year = Number(name);
	if (!Number.isInteger(year)) {
		throw new Error(`Session name is not a year: "${name}"`);
	}
	return year;
};
