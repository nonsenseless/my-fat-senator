/**
 * Which decennial census weighs a session. A census takes effect with the
 * congress elected under its apportionment, which convenes three years after
 * the count: the 2010 census first applies to the 113th Congress (2013).
 */

const APPORTIONMENT_LAG_YEARS = 3;

/**
 * Census years whose populations we hold, newest first. To add one, register it
 * here and load its populations (scripts/populate-census-data.ts).
 */
const CENSUS_YEARS = [2020, 2010];

/**
 * The census year a calendar-year session uses: 2013–2022 use 2010, 2023 onward
 * 2020. Earlier sessions predate every census we hold and get none.
 */
export const censusYearForSession = (sessionYear: number): number | null =>
	CENSUS_YEARS.find((censusYear) => censusYear + APPORTIONMENT_LAG_YEARS <= sessionYear) ?? null;
