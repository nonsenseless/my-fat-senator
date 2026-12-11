import { CensusService } from '../models/census';

import { censusYearForSession } from './census';
import { congressForYear, sessionDates, sessionYear } from './congressional-calendar';

/**
 * The fields a calendar-year session derives from its year: congress, dates and
 * census. Shared by session creation and scripts/backfill-sessions.ts.
 */
export const sessionAttributes = async (name: string, censusService: CensusService) => {
	const year = sessionYear(name);
	const censusYear = censusYearForSession(year);
	const census = censusYear === null ? null : await censusService.findByYear(censusYear);
	if (censusYear !== null && !census) {
		console.warn(`Session ${name} should use the ${censusYear} census, which is not loaded.`);
	}
	return {
		congress: congressForYear(year),
		...sessionDates(year),
		censusId: census?.id ?? null,
	};
};
