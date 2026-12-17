import { describe, expect, it } from 'vitest';

import { censusYearForSession } from './census';

describe('censusYearForSession', () => {
	it.each([
		[2010, null],
		[2011, 2010],
		[2012, 2010],
		[2020, 2010],
		[2021, 2020],
		[2024, 2020],
	])('weighs the %i session with the %s census', (sessionYear, censusYear) => {
		expect(censusYearForSession(sessionYear)).toBe(censusYear);
	});
});
