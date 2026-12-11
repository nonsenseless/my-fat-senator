import { describe, expect, it } from 'vitest';

import { capitolDay, congressForYear, parseDay, sessionDates } from './congressional-calendar';

describe('congressional calendar', () => {
	it('dates an evening vote by the day in Washington, not in UTC', () => {
		expect(capitolDay(new Date('2012-05-03T21:30:00-04:00'))).toEqual(parseDay('2012-05-03'));
	});

	it('numbers congresses from the session year', () => {
		expect(congressForYear(2012)).toBe(112);
		expect(congressForYear(2013)).toBe(113);
		expect(congressForYear(2024)).toBe(118);
	});

	it('runs a session from January 3 to January 3', () => {
		expect(sessionDates(2012)).toEqual({ startDate: parseDay('2012-01-03'), endDate: parseDay('2013-01-03') });
	});

	it('rejects a malformed day', () => {
		expect(() => parseDay('2012-5-3')).toThrow();
	});
});
