import { describe, expect, it } from 'vitest';
import type { Activity, Course, Routine } from '#lib/types.ts';
import { maxPlanned, planNotifications, zonedDate } from './plan.ts';

const everyDay = [0, 1, 2, 3, 4, 5, 6];
const activity = (id: string, start: number, end: number, more: Partial<Activity> = {}): Activity => ({
	uuid: `u-${id}`, id: `activity-${id}`, title: id, sectionTitle: 'Day', start, end, days: everyDay, icon: 'x', color: 'mint',
	optional: false, showEnd: true, training: false, classDaysOnly: false, nowOnly: false, closedDates: [], ...more
});
const routine = (items: Activity[], timezone = 'Asia/Bangkok'): Routine => ({
	timezone, timezoneLabel: '', maidDays: [], holidays: [], plates: [], foodGroups: [], nutrition: [],
	sections: [{ uuid: 's', id: 'phase-day', title: 'Day', items }]
});
const course = (more: Partial<Course> = {}): Course => ({
	id: 'c', name: 'Sample class', days: everyDay, startDate: '2026-01-01', lessons: [], students: [], assignments: [], ...more
});
const on = { on: true, muted: [] };
// Wednesday, 7:00 in Bangkok (UTC+7, no clock changes).
const from = new Date('2026-03-04T00:00:00Z');
const plan = (items: Activity[], days = 1, settings: { on: boolean; muted: string[] } = on) => planNotifications(routine(items), from, days, settings);

describe('zonedDate', () => {
	it('uses the zone given', () => {
		expect(zonedDate('2026-03-04', 480, 'Asia/Bangkok').toISOString()).toBe('2026-03-04T01:00:00.000Z');
		expect(zonedDate('2026-03-04', 480, 'America/New_York').toISOString()).toBe('2026-03-04T13:00:00.000Z');
	});
	it('is right on both sides of a clock change', () => {
		expect(zonedDate('2026-03-08', 60, 'America/New_York').toISOString()).toBe('2026-03-08T06:00:00.000Z');
		expect(zonedDate('2026-03-08', 240, 'America/New_York').toISOString()).toBe('2026-03-08T08:00:00.000Z');
		expect(zonedDate('2026-11-01', 240, 'America/New_York').toISOString()).toBe('2026-11-01T09:00:00.000Z');
	});
});

describe('planNotifications', () => {
	it('gives the start, end and place', () => {
		expect(plan([activity('office', 480, 1020, { place: { id: 'p', name: 'Sample place' } })])).toEqual([
			{ id: expect.any(Number), title: 'office', body: 'Until 5:00 PM · Sample place', at: new Date('2026-03-04T01:00:00Z') }
		]);
	});
	it('is empty when off, and leaves out muted activities', () => {
		const items = [activity('a', 480, 500), activity('b', 490, 500)];
		expect(plan(items, 1, { on: false, muted: [] })).toEqual([]);
		expect(plan(items, 1, { on: true, muted: ['u-a'] }).map((entry) => entry.title)).toEqual(['b']);
	});
	it('covers only the window ahead, in order', () => {
		// 6:00 and 7:00 are not ahead today, so they come tomorrow; 23:00 to 7:00 crosses midnight.
		const result = plan([activity('sleep', 1380, 1860), activity('early', 360, 400), activity('now', 420, 430)]);
		expect(result.map((entry) => [entry.title, entry.at.toISOString()])).toEqual([
			['sleep', '2026-03-04T16:00:00.000Z'], ['early', '2026-03-04T23:00:00.000Z'], ['now', '2026-03-05T00:00:00.000Z']
		]);
		expect(result[0].body).toBe('Until 7:00 AM');
		expect(plan([activity('sleep', 1380, 1860)], 3)).toHaveLength(3);
	});
	it('skips other weekdays, closed dates, now-only and optional activities', () => {
		expect(plan([
			activity('sunday', 480, 500, { days: [0] }), activity('closed', 480, 500, { closedDates: ['2026-03-04'] }),
			activity('now', 480, 500, { nowOnly: true }), activity('optional', 480, 500, { optional: true })
		])).toEqual([]);
	});
	it('names running classes and skips class-day blocks without one', () => {
		const teaching = (more: Partial<Course>) => activity('teach', 1080, 1200, { classDaysOnly: true, classes: [course(more)] });
		expect(plan([teaching({})])[0].body).toBe('Until 8:00 PM · Sample class');
		expect(plan([teaching({ finalExamDate: '2026-03-03' })])).toEqual([]);
		expect(plan([teaching({ days: [0] })])).toEqual([]);
	});
	it('names the muscle group from the dated plan and skips optional sessions', () => {
		const gym = (optional: boolean) => activity('gym', 1080, 1200, {
			workouts: { wednesday: { muscleGroup: 'Old', exercises: [] } },
			workoutPlans: [{ id: 'w', title: 'Plan', startDate: '2026-03-01', workouts: { wednesday: { muscleGroup: 'Legs', optional, exercises: [] } } }]
		});
		expect(plan([gym(false)])[0].body).toBe('Until 8:00 PM · Legs');
		expect(plan([gym(true)])).toEqual([]);
	});
	it('has unique 32-bit ids and a hard cap', () => {
		const items = Array.from({ length: 300 }, (_, index) => activity(`a${index}`, 480 + (index % 60), 600));
		const result = plan(items, 3);
		expect(result).toHaveLength(maxPlanned);
		expect(new Set(result.map((entry) => entry.id)).size).toBe(maxPlanned);
		expect(Math.max(...result.map((entry) => entry.id))).toBeLessThan(2 ** 31);
	});
});
