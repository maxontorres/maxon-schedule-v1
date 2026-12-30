// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('#lib/data/store.svelte.ts', () => ({ store: { routine: { timezone: 'Asia/Vientiane' } } }));

async function load(now: string) {
	vi.setSystemTime(new Date(now));
	vi.resetModules();
	return import('#lib/ui.svelte.ts');
}
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

test('the shown day follows the clock past midnight in the routine time zone', async () => {
	const { clock, view } = await load('2027-02-03T16:59:00Z'); // 23:59 in Vientiane
	expect([clock.today, clock.minute]).toEqual(['2027-02-03', 1439]);
	vi.advanceTimersByTime(60_000);
	expect([clock.today, clock.minute, view.displayedDay]).toEqual(['2027-02-04', 0, '2027-02-04']);
});

test('now only changes with the minute', async () => {
	const { clock } = await load('2027-02-03T03:00:00Z');
	const before = clock.now;
	vi.advanceTimersByTime(59_000);
	expect(clock.now).toBe(before);
	vi.advanceTimersByTime(1000);
	expect(clock.now).not.toBe(before);
});

test('a chosen day stays put, and choosing today follows the clock again', async () => {
	const { view } = await load('2027-02-03T03:00:00Z');
	view.choose('2027-02-10');
	vi.advanceTimersByTime(86_400_000);
	expect(view.displayedDay).toBe('2027-02-10');
	view.choose('2027-02-04');
	expect(view.chosenDay).toBeNull();
});

test('the week text opens on the Monday, and a report never on a week to come', async () => {
	const { openWeekText, weekText } = await load('2027-02-07T03:00:00Z'); // a Sunday
	openWeekText({ iso: '2027-02-10', trainingOnly: true });
	expect({ ...weekText }).toEqual({ open: true, monday: '2027-02-08', trainingOnly: true, report: false });
	openWeekText({ iso: '2027-02-10', report: true });
	expect({ ...weekText }).toEqual({ open: true, monday: '2027-02-01', trainingOnly: false, report: true });
});
