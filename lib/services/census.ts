/**
 * Which decennial census weighs a session. Senate weights are plain state
 * populations, so a session uses the latest count taken before its year.
 */

/**
 * Census years whose populations we hold, newest first. To add one, register it
 * here and load its populations (scripts/populate-census-data.ts).
 */
const CENSUS_YEARS = [2020, 2010];

/**
 * The census year a calendar-year session uses: the most recent one strictly
 * before the session year. 2011–2020 use 2010, 2021 onward 2020; 2010 and
 * earlier predate every census we hold and get none.
 */
export const censusYearForSession = (sessionYear: number): number | null =>
	CENSUS_YEARS.find((censusYear) => censusYear < sessionYear) ?? null;
