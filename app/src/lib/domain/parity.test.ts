// @vitest-environment node
// Runs version 1's console.js and compares its output with this port, on the public schedule.json and an invented log.
import vm from 'node:vm';
import { expect, test } from 'vitest';
import type { Activity, Log, Targets } from '#lib/types.ts';
import { activityArt, exerciseArt, muscleGroupArt } from './art.ts';
import { formatClock, formatDayHeading, formatFullDate, shiftDay, weekNumber } from './dates.ts';
import { buildFitnessReport, buildRoutineText, buildWeekText } from './reports.ts';
import { activityLabel, allActivities, getScheduleState, routineTimeLabel, shownOnDate, type ScheduleEvent } from './schedule.ts';
import { toRoutine, v1File, v1Json } from './v1-fixture.ts';
import { nextTargetText, progressExercise, selectWorkout, workoutForDate } from './workouts.ts';

const log: Log = {
	'2026-12-21': { exercises: { 'EZ-Bar Biceps Curl': { load: '10 kg/side', reps: '3 × 8', effort: 'easy' }, 'Hammer Curl': { load: '12', reps: '2 × 10', effort: 'moderate' } }, note: 'Good energy' },
	'2026-12-22': { exercises: { 'Smith Machine Squat': { load: '15 kg/side', reps: '4 × 8', effort: 'moderate' }, 'Seated Leg Press': { load: 'Setting 60', reps: '3 × 12', effort: 'easy' } }, daily: { weight: 80.5, food: true } },
	'2026-12-23': { training: { 'activity-muay-lao-wednesday': true }, daily: { screens: true } },
	'2026-12-24': { exercises: { 'Barbell Bench Press': { load: '67.5 kg total', reps: '3 × 6', effort: 'easy', note: 'Last set slow' }, 'Push-ups': { reps: '1 × 53', effort: 'easy' } } },
	'2026-12-25': { note: 'Only a note' },
	'2026-12-28': { exercises: { 'EZ-Bar Biceps Curl': { load: '12.5', reps: '3 × 8', effort: 'moderate' }, 'Hammer Curl': { load: '10 kg/hand', reps: '2 × 10', effort: 'moderate' } }, daily: { weight: 80.1, food: true, screens: true } },
	'2026-12-29': { exercises: { 'Smith Machine Squat': { load: '15 kg/side', reps: '4 × 8', effort: 'moderate' }, 'Romanian Deadlift': { load: '45 kg total', reps: '3 × 10', effort: 'easy' } } },
	'2027-01-02': { training: { 'activity-muay-lao-saturday': true } },
	'2027-01-04': { exercises: { 'EZ-Bar Biceps Curl': { load: '10 kg/side', reps: '3 × 8', effort: 'easy' }, 'Hammer Curl': { load: '10 kg/hand', reps: '2 × 10', effort: 'moderate' }, 'Wrist Curl': { note: 'Skipped' } }, daily: { weight: 80.1 } },
	'2027-01-08': { exercises: { 'Leg Curl Machine': { load: '30 kg', reps: '3 × 10', effort: 'easy' }, 'Lat Pulldown': { reps: '3 × 8' } } },
	'2027-01-11': { exercises: { 'EZ-Bar Biceps Curl': { load: '12.5 kg/side', reps: '8, 8, 6', effort: 'moderate' }, 'Hammer Curl': { load: '8 kg/hand', reps: '2 × 10' } }, note: 'Strong' },
	'2027-01-18': { exercises: { 'EZ-Bar Biceps Curl': { load: '12.5 kg/side', reps: '3 × 8', effort: 'moderate' } }, daily: { weight: 81 } }
};
const targets: Targets = { '2026-12-28': { 'EZ-Bar Biceps Curl': '12.5 kg/side' }, '2027-01-11': { 'EZ-Bar Biceps Curl': '12.5 kg/side' }, '2027-01-25': { 'EZ-Bar Biceps Curl': '15 kg/side' }, '2027-01-15': { 'Leg Curl Machine': '30 kg' } };

type Json = any;
// console.js touches the page while it loads. This stands in for any element: every property is itself.
const page: Json = new Proxy(function () {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => '' : page), apply: () => page, set: () => true });
const v1: Json = vm.createContext({
	Intl, Date, URL, console, setInterval() {}, requestAnimationFrame() {},
	window: { addEventListener() {}, location: { hash: '' } },
	document: { getElementById: () => page, querySelector: () => page, querySelectorAll: () => [], createElement: () => page, addEventListener() {}, currentScript: null }
});
const source = v1File('console.js');
vm.runInContext(source.slice(source.indexOf('// Routine data')).replace(/loadRoutine\(\);\s*$/, ''), v1);

function load(json: Json) {
	const old = v1.normalizeRoutine(structuredClone(json));
	v1.configureTimeZone(old);
	v1.workoutLog = () => log;
	v1.workoutTargets = () => targets;
	const items: Json[] = old.sections.flatMap((section: Json) => section.items);
	// activityLabel reads the row's title from the page.
	for (const item of items) item.row = { querySelector: () => ({ textContent: `${item.title}${item.optional ? ' (optional)' : ''}` }) };
	const routine = toRoutine(json);
	return { old, items, routine, activities: allActivities(routine) };
}
const base = load(v1Json());
// The same routine with cases schedule.json lacks: the ongoing plan ends (a week with no plan), an optional session, a pending exam.
const changedJson = v1Json();
const changedItems: Json[] = changedJson.sections.flatMap((section: Json) => section.items);
const changedGym = changedItems.find((item) => item.workoutPlans);
changedGym.workoutPlans.at(-1).endDate = '2027-01-10';
changedGym.workouts.friday.optional = true;
changedGym.workoutPlans[0].workouts.friday.optional = true;
delete changedItems.find((item) => item.id === 'activity-teaching').classes[0].finalExamDate;
const changed = load(changedJson);

const plain = (value: unknown) => JSON.parse(JSON.stringify(value ?? null));
const days = Array.from({ length: 58 }, (_, index) => shiftDay('2026-12-20', index)); // to 2027-02-15
const mondays = Array.from({ length: 11 }, (_, index) => shiftDay('2026-12-14', index * 7));

test.each([['schedule.json', 5, base], ['changed routine', 30, changed]])('schedule state, labels and visible rows match version 1: %s, every %i minutes', { timeout: 60000 }, (_, step, { items, activities, routine }) => {
	const brief = (event: ScheduleEvent | Json | null, label: string) => event && { id: event.id, start: event.start, end: event.end, optional: !!event.optional, label };
	let compared = 0;
	for (const day of days) {
		for (let minute = 0; minute < 1440; minute += step) {
			const date = new Date(Date.parse(`${day}T00:00:00+07:00`) + minute * 60000);
			const was = v1.getScheduleState(date, items), now = getScheduleState(date, activities, routine.timezone);
			const wanted = { minute: was.minute, until: was.until }, got = { minute: now.minute, until: now.until };
			for (const key of ['current', 'also', 'next'] as const) {
				Object.assign(wanted, { [key]: brief(was[key], was[key] && v1.activityLabel(was[key], date)) });
				Object.assign(got, { [key]: brief(now[key], now[key] ? activityLabel(now[key], day) : '') });
			}
			// Compare as text first: expect() on every one of these would be slow.
			if (JSON.stringify(got) !== JSON.stringify(wanted)) expect(got, `${day} ${minute}`).toEqual(wanted);
			compared++;
		}
		const weekday = new Date(day).getUTCDay();
		expect(activities.filter((item) => shownOnDate(item, day)).map((item) => item.id), day)
			.toEqual(items.filter((item) => !item.nowOnly && item.days.includes(weekday) && !v1.offOnDate(item, day, weekday)).map((item) => item.id));
	}
	expect(compared).toBe(58 * 1440 / step);
	expect(activities.map(routineTimeLabel)).toEqual(items.map((item) => v1.routineTimeLabel(item)));
});

test.each([['schedule.json', base], ['changed routine', changed]])('week text, fitness report and routine text match version 1: %s', (_, { old, routine }) => {
	for (const monday of mondays) {
		for (const trainingOnly of [false, true]) expect(buildWeekText(routine, monday, trainingOnly, log, targets)).toBe(v1.buildWeekText(old, monday, trainingOnly));
		for (const today of ['2026-12-23', '2026-12-31', '2027-01-04', '2027-01-17', '2027-02-15'])
			expect(buildFitnessReport(routine, monday, today, log, targets), `${monday} on ${today}`).toBe(v1.buildFitnessReport(old, monday, today).replace(/Food on target: .*\r\n/, '')); // dropped after version 1
	}
	const text = buildRoutineText(routine, log);
	expect(text).toBe(v1.buildRoutineText(old));
	expect(text).toContain('Student Three: 8/10');
	expect(text).toMatch(/Logged(:| 2027-01-11:)/);
	expect(text).not.toContain('undefined');
});

test.each([['schedule.json', base], ['changed routine', changed]])('workouts and weight progression match version 1: %s', (_, { items, activities }) => {
	const old = items.find((item) => item.workoutPlans), gym = activities.find((item) => item.workoutPlans) as Activity;
	let raised = 0;
	for (const day of days) {
		const was = v1.workoutForDate(old, day), now = workoutForDate(gym, day);
		const brief = (selected: Json) => plain({ day: selected.day, date: selected.date, status: selected.status, title: selected.plan?.title, start: selected.plan?.startDate, end: selected.plan?.endDate, names: selected.workout?.exercises.map((exercise: Json) => exercise.name) });
		expect(brief(now)).toEqual(brief(was));
		const wasNext = v1.selectWorkout(old, new Date(day).getUTCDay(), day), next = selectWorkout(gym, day);
		expect([next.day, next.date, next.today, next.workout.muscleGroup]).toEqual([wasNext.day, wasNext.date, wasNext.today, wasNext.workout.muscleGroup]);
		for (const exercise of now.workout?.exercises ?? []) {
			for (const picks of [targets, {}]) {
				const progress = progressExercise(gym, day, exercise, log, picks);
				expect(plain(progress), `${day} ${exercise.name}`).toEqual(plain(v1.progressExercise(old, day, exercise, log, picks)));
				if (progress.increase) raised++;
			}
			const done = log[day]?.exercises?.[exercise.name];
			if (done) expect(nextTargetText(gym, day, exercise.name, done, log)).toBe(v1.nextTargetText(old, day, exercise.name, done));
		}
	}
	expect(raised).toBeGreaterThan(3);
});

test('dates and art maps match version 1', () => {
	for (let day = '2024-12-25'; day < '2028-01-10'; day = shiftDay(day, 1)) expect(weekNumber(day), day).toBe(v1.weekNumber(day));
	const v1Text = (code: string) => vm.runInContext(code, v1);
	expect(formatDayHeading('2027-01-04', '2027-02-01')).toBe(v1Text("shortDate.format(new Date('2027-01-04'))"));
	expect(formatDayHeading('2026-12-31', '2027-02-01')).toBe(v1Text("fullDate.format(new Date('2026-12-31'))"));
	expect(formatFullDate('2026-12-31')).toBe(formatDayHeading('2026-12-31', '2027-02-01'));
	expect(formatClock(new Date('2026-12-08T17:05:00Z'), 'Asia/Vientiane')).toBe(v1Text("nowTimeFormatter.format(new Date('2026-12-08T17:05:00Z'))"));
	const rooted = (name: string) => JSON.parse(JSON.stringify(v1Text(name)).replaceAll('"icons/', '"/icons/'));
	// The app intentionally extends version 1 with a Lock In sleeping avatar and revised muscle maps.
	const expectedActivityArt = rooted('activityArt');
	expectedActivityArt.moon.lockIn = '/icons/lock-in/sleep.png';
	expect(plain(activityArt)).toEqual(expectedActivityArt);
	const expectedExerciseArt = rooted('exerciseArt');
	expectedExerciseArt['Chest-Supported Dumbbell Row'] = {
		src: '/icons/chest-supported-dumbbell-row.gif',
		still: '/icons/chest-supported-dumbbell-row.png',
		alt: 'Avatar lying chest-down on an incline bench, rowing two dumbbells with palms facing inward and lowering them under control'
	};
	expect(plain(exerciseArt)).toEqual(expectedExerciseArt);
	const expectedMuscleArt = rooted('muscleGroupArt');
	expectedMuscleArt.flex.alt = 'Front and back views with biceps, triceps, forearms and shoulders highlighted in red';
	expectedMuscleArt.pulldown.alt = 'Front and back views with back, rear shoulders, biceps, forearms and hamstrings highlighted in red';
	expect(plain(muscleGroupArt)).toEqual(expectedMuscleArt);
});
