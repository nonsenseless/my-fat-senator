import { describe, expect, it } from 'vitest';

import { censusYearForSession } from './census';

describe('censusYearForSession', () => {
	it.each([
		[2012, null],
		[2013, 2010],
		[2022, 2010],
		[2023, 2020],
		[2024, 2020],
	])('weighs the %i session with the %s census', (sessionYear, censusYear) => {
		expect(censusYearForSession(sessionYear)).toBe(censusYear);
	});
});
