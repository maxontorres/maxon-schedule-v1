// @vitest-environment node
import { expect, test } from 'vitest';
import type { Iso, Log } from '#lib/types.ts';
import { alcoholFree, dayCount, drinkDays } from './alcohol.ts';
import { buildFitnessReport } from './reports.ts';
import { toRoutine, v1Json } from './v1-fixture.ts';

test.each<[string, Iso, Iso[], Iso, number, number, number]>([
	['starts today', '2027-01-10', [], '2027-01-10', 0, 0, 0],
	['no drinks', '2027-01-01', [], '2027-01-11', 10, 10, 10],
	['a drink today', '2027-01-01', ['2027-01-11'], '2027-01-11', 0, 10, 10],
	['a drink yesterday', '2027-01-01', ['2027-01-10'], '2027-01-11', 0, 9, 9],
	['a drink in the middle', '2027-01-01', ['2027-01-04'], '2027-01-11', 6, 6, 9],
	['the best streak is an old one', '2027-01-01', ['2027-01-08'], '2027-01-11', 2, 7, 9],
	['two drinks in a row', '2027-01-01', ['2027-01-04', '2027-01-05'], '2027-01-11', 5, 5, 8],
	['a drink on the first day', '2027-01-01', ['2027-01-01'], '2027-01-03', 1, 1, 1],
	['drinks before the start or in the future', '2027-01-05', ['2027-01-02', '2027-01-20'], '2027-01-11', 6, 6, 6],
	['over a leap day and a new year', '2027-12-31', [], '2028-03-01', 61, 61, 61]
])('%s', (_, since, drinks, today, current, best, total) => {
	expect(alcoholFree(since, drinks, today)).toEqual({ current, best, total });
});
test('drink days come sorted from the log, and one day is singular', () => {
	expect(drinkDays({ '2027-01-05': { daily: { alcohol: true } }, '2027-01-02': { daily: { alcohol: true } }, '2027-01-03': { daily: { food: true } } })).toEqual(['2027-01-02', '2027-01-05']);
	expect([0, 1, 2].map(dayCount)).toEqual(['0 days', '1 day', '2 days']);
});
test('the fitness report shows the week only when the counter is on', () => {
	const routine = toRoutine(v1Json()), log: Log = { '2027-01-06': { daily: { alcohol: true } }, '2027-01-18': { daily: { alcohol: true } } };
	const report = (since: Iso | undefined, monday: Iso, today: Iso) => buildFitnessReport({ ...routine, alcoholFreeSince: since }, monday, today, log, {});
	expect(report(undefined, '2027-01-11', '2027-01-20')).not.toContain('Alcohol');
	expect(report('2027-01-18', '2027-01-11', '2027-01-20')).not.toContain('Alcohol');
	expect(report('2027-01-01', '2027-01-04', '2027-01-20')).toContain('Alcohol-free: 6 of 7 days · streak 4 days');
	// The drink on the next Monday does not change how this week ended.
	expect(report('2027-01-01', '2027-01-11', '2027-01-20')).toContain('Alcohol-free: 7 of 7 days · streak 11 days');
	expect(report('2027-01-01', '2027-01-18', '2027-01-18')).toContain('Alcohol-free: nothing to count yet · streak 0 days');
});
