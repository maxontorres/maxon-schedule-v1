// @vitest-environment node
import { existsSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { Activity, Course, Log, Routine } from '#lib/types.ts';
import { activityArt, exerciseArt, kingdomFallbackArt, lockInFallbackArt, muscleGroupArt } from './art.ts';
import { dayNameOf, isIso, localDay, localMinute, mondayOf, shiftDay, weekdayOf, weekNumber } from './dates.ts';
import { buildFitnessReport, buildRoutineText, buildWeekText } from './reports.ts';
import { activeCourses, activityLabel, allActivities, durationLabel, formatExamDate, formatScheduleTime, getScheduleState, holidayName, scheduleDayLabel, shownOnDate, visibleCourses } from './schedule.ts';
import { toRoutine, v1Json } from './v1-fixture.ts';
import { activityErrors, courseErrors, planErrors, planOverlap } from './validate.ts';
import { formatLoad, hasGymLog, nextTargetText, parseLoad, progressExercise, progressWorkout, raiseLoad, selectWorkout, stepsFor, stepText, totalWeightText, trainingDone, workoutForDate } from './workouts.ts';

const zone = 'Asia/Vientiane';
const routine = toRoutine(v1Json()), activities = allActivities(routine);
const byId = (id: string, from: Routine = routine) => allActivities(from).find((item) => item.id === id) as Activity;
const gym = byId('activity-gym');
const at = (day: string, time: string) => getScheduleState(new Date(`${day}T${time}:00+07:00`), activities, zone);
const current = (day: string, time: string) => at(day, time).current?.id ?? null;
const course = (extra: Partial<Course>): Course => ({ id: 'c', name: 'Class', days: [1, 2, 3, 4], startDate: '2026-10-01', lessons: [], students: [], assignments: [], ...extra });
const withClasses = (...classes: Course[]): Activity => ({ ...byId('activity-teaching'), classes });

describe('dates', () => {
	test('weeks start on Monday and follow ISO numbering', () => {
		expect(mondayOf('2027-01-03')).toBe('2026-12-28');
		expect(mondayOf('2027-01-04')).toBe('2027-01-04');
		expect([weekNumber('2027-01-03'), weekNumber('2027-01-04')]).toEqual([53, 1]);
		expect([shiftDay('2026-12-31', 1), weekdayOf('2027-01-01'), dayNameOf('2027-01-03')]).toEqual(['2027-01-01', 5, 'sunday']);
	});
	test('the day and minute follow the time zone', () => {
		const date = new Date('2026-12-07T17:00:00Z');
		expect([localDay(date, zone), localMinute(date, zone)]).toEqual(['2026-12-08', 0]);
		expect([localDay(date, 'UTC'), localMinute(date, 'UTC')]).toEqual(['2026-12-07', 1020]);
	});
	test('only real calendar dates are valid', () => {
		expect(isIso('2028-02-29')).toBe(true);
		for (const bad of ['2026-02-30', '2026-13-01', '2026-1-1', '', null]) expect(isIso(bad)).toBe(false);
	});
});

describe('schedule state', () => {
	test('training changes to the shake at 7:30 AM and shower at 7:35', () => {
		const now = at('2026-12-08', '06:54');
		expect([now.current?.id, now.next?.id, now.until]).toEqual(['activity-gym', 'activity-protein-shake', 450]);
		expect(current('2026-12-08', '07:30')).toBe('activity-protein-shake');
		expect(current('2026-12-08', '07:35')).toBe('activity-shower');
	});
	test('lunch interrupts office time; the optional snack runs alongside it', () => {
		expect([at('2026-12-08', '11:59').until, current('2026-12-08', '12:00'), current('2026-12-08', '12:30')]).toEqual([720, 'activity-lunch', 'activity-office']);
		const snack = at('2026-12-08', '15:30');
		expect([snack.current?.id, snack.also?.id, snack.until]).toEqual(['activity-office', 'activity-snack', 1050]);
	});
	test('weekend teaching runs only on dates with a running class', () => {
		expect(current('2026-12-19', '09:00')).toBe('activity-saturday-teaching-1');
		expect(current('2027-01-17', '09:00')).toBe('activity-sunday-teaching');
		for (const day of ['2027-03-20', '2026-12-12', '2026-12-13', '2027-01-10']) expect(current(day, '09:00')).toBeNull();
	});
	test('sleep spans midnight, and the next day is labeled', () => {
		for (const day of ['2026-12-08', '2026-12-14']) {
			const night = at(day, '00:00');
			expect([night.current?.id, night.until, night.next?.id]).toEqual(['activity-sleep', 360, 'activity-wake']);
		}
		const late = at('2026-12-13', '23:59');
		expect([late.until, scheduleDayLabel(late.next?.start ?? 0)]).toEqual([1800, 'Tomorrow · ']);
	});
	test('closures over New Year hide the gym and teaching, not Muay Lao', () => {
		for (const day of ['2026-12-31', '2027-01-01']) {
			expect(at(day, '06:45').next?.id).toBe('activity-protein-shake');
			expect(shownOnDate(gym, day)).toBe(false);
		}
		expect(shownOnDate(gym, '2027-01-04')).toBe(true);
		expect(current('2026-12-31', '18:00')).toBeNull();
		expect(current('2027-01-02', '15:15')).toBe('activity-muay-lao-saturday');
		expect(current('2027-01-04', '18:00')).toBe('activity-teaching');
	});
	test('a sparse week labels the next activity beyond tomorrow', () => {
		const weekly = { ...byId('activity-lunch'), start: 540, end: 600, days: [1] };
		const state = getScheduleState(new Date('2026-12-08T10:00:00+07:00'), [weekly], zone);
		expect([state.current, state.next?.start, scheduleDayLabel(state.next?.start ?? 0)]).toEqual([null, 6 * 1440 + 540, 'In 6 days · ']);
		const empty = getScheduleState(new Date(), [], zone);
		expect([empty.current, empty.next, empty.until]).toEqual([null, null, undefined]);
	});
	test('an optional weekday workout is skipped as next, and only its label says optional', () => {
		const optional = { ...gym, workoutPlans: undefined, workouts: { tuesday: { muscleGroup: 'Legs', optional: true, exercises: [] } } };
		const list = activities.map((item) => (item === gym ? optional : item));
		const early = getScheduleState(new Date('2026-12-08T06:10:00+07:00'), list, zone);
		expect(early.next?.id).toBe('activity-protein-shake');
		const now = getScheduleState(new Date('2026-12-08T06:40:00+07:00'), list, zone).current;
		expect(now?.optional).toBe(true);
		expect(now && activityLabel(now, '2026-12-08')).toBe('Gym · Legs (optional)');
		expect(activityLabel(byId('activity-coffee'), '2026-12-08')).toBe('Americano (optional)');
	});
	test('times and durations', () => {
		expect([0, 720, 1770].map(formatScheduleTime)).toEqual(['12:00 AM', '12:00 PM', '5:30 AM']);
		expect([45, 60, 95].map(durationLabel)).toEqual(['45 min', '1 h', '1 h 35 min']);
	});
	test('holidays only label a date', () => {
		expect(holidayName(routine, '2027-04-14')).toBe('Lao New Year');
		expect([holidayName(routine, '2027-04-19'), holidayName(null, '2027-04-14')]).toEqual(['', '']);
		expect(shownOnDate(byId('activity-office'), '2027-04-14')).toBe(false);
		expect(shownOnDate(byId('activity-office'), '2027-07-20')).toBe(true);
	});
});

describe('classes', () => {
	const termA = course({ name: 'Term A', finalExamDate: '2026-12-08' }), termB = course({ name: 'Term B', startDate: '2026-12-09', finalExamDate: '2027-03-09' });
	const names = (list: Course[]) => list.map((entry) => entry.name);
	test('terms roll over after an inclusive final exam', () => {
		const teaching = withClasses(termA, termB);
		expect(names(visibleCourses(teaching, '2026-12-08'))).toEqual(['Term A']);
		expect(names(visibleCourses(teaching, '2026-12-09'))).toEqual(['Term B']);
		expect(visibleCourses(teaching, '2027-03-10')).toEqual([]);
		expect(activityLabel(teaching, '2026-12-08')).toBe('Teaching · Term A');
		expect(activityLabel(teaching, '2027-03-10')).toBe('Teaching');
	});
	test('an upcoming class shows without being active, and an exam day shows off its usual days', () => {
		const later = course({ name: 'Later', startDate: '2027-02-01' }), sooner = course({ name: 'Sooner', startDate: '2027-01-04' });
		expect(names(visibleCourses(withClasses(later, sooner), '2026-12-08'))).toEqual(['Sooner']);
		expect(activeCourses(withClasses(later, sooner), '2026-12-08')).toEqual([]);
		const exam = withClasses(course({ days: [1], finalExamDate: '2026-12-10' }));
		expect([visibleCourses(exam, '2026-12-10').length, activeCourses(exam, '2026-12-10').length]).toEqual([1, 0]);
	});
	test('without an exam date a class stays active and shows Pending', () => {
		const pending = course({});
		expect(activeCourses(withClasses(pending), '2028-12-05')).toHaveLength(1);
		expect([formatExamDate(pending), formatExamDate(termA)]).toEqual(['Pending', 'Dec 8, 2026']);
	});
});

describe('workouts', () => {
	const loads = (iso: string) => workoutForDate(gym, iso).workout?.exercises.map((exercise) => exercise.load);
	test('each date finds its plan, and a plan never fills a week without one', () => {
		expect(loads('2026-12-21')?.[0]).toBe('10 kg/side');
		expect(workoutForDate(gym, '2026-12-14').status).toBe('reference');
		expect(workoutForDate(gym, '2026-12-23')).toMatchObject({ status: 'dated', workout: undefined });
		expect(workoutForDate(gym, '2028-02-29').plan?.startDate).toBe('2027-01-04');
		const ended = { ...gym, workoutPlans: gym.workoutPlans?.filter((plan) => plan.endDate) };
		expect(workoutForDate(ended, '2027-01-04')).toMatchObject({ status: 'missing', workout: { exercises: [] } });
	});
	test('rest days select the next session', () => {
		expect(selectWorkout(gym, '2026-12-23')).toMatchObject({ date: '2026-12-24', day: 'thursday', today: false });
		expect(selectWorkout({ ...gym, workouts: {}, workoutPlans: [] }, '2026-12-23')).toMatchObject({ date: '2026-12-23', today: true, workout: { muscleGroup: 'No gym session' } });
	});
	test('loads parse, format and step by unit', () => {
		expect(parseLoad('setting 60')).toEqual({ prefix: 'Setting ', value: 60, unit: '' });
		expect([parseLoad('Bodyweight'), parseLoad(undefined), parseLoad('8 lb')]).toEqual([null, null, null]);
		const best = (text: string) => { const load = parseLoad(text)!; return raiseLoad(load, stepsFor(load)[1]); };
		expect(['10 kg/hand', '10 kg/side', '50 KG total', '30 kg', 'Setting 60'].map(best)).toEqual(['12 kg/hand', '12.5 kg/side', '55 kg total', '31.25 kg', 'Setting 65']);
		expect([stepText(parseLoad('10 kg')!, -2.5), stepText(parseLoad('Setting 5')!, 5)]).toEqual(['−2.5 kg', '+5']);
		expect(formatLoad({ prefix: '', value: 0.1 + 0.2, unit: 'kg' })).toBe('0.3 kg');
	});
	const curl = workoutForDate(gym, '2027-01-04').workout!.exercises[0], hammer = workoutForDate(gym, '2027-01-04').workout!.exercises[2];
	const done = (load: string, effort?: 'easy' | 'moderate') => ({ load, reps: '3 × 8', effort });
	test('an Easy or two Moderates offer an increase, and the pick becomes the load', () => {
		const log: Log = { '2027-01-04': { exercises: { [curl.name]: done('10 kg/side', 'easy'), [hammer.name]: done('10 kg/hand', 'moderate') } }, '2027-01-11': { exercises: { [hammer.name]: done('10 kg/hand', 'moderate') } } };
		expect(progressExercise(gym, '2027-01-11', curl, log, {})).toMatchObject({ load: '10 kg/side', change: undefined, last: { date: '2027-01-04', load: '10 kg/side', effort: 'easy' }, increase: { value: 10 } });
		expect(progressExercise(gym, '2027-01-11', curl, log, { '2027-01-11': { [curl.name]: '12.5 kg/side' } })).toMatchObject({ load: '12.5 kg/side', picked: '12.5 kg/side', change: '+2.5 kg' });
		expect(progressExercise(gym, '2027-01-11', hammer, log, {}).increase).toBeNull();
		expect(progressExercise(gym, '2027-01-18', hammer, log, {}).increase).toMatchObject({ value: 10 });
		const day = log['2027-01-04'].exercises!;
		expect(nextTargetText(gym, '2027-01-04', curl.name, day[curl.name], log)).toBe('Next time: time to increase. Try 12.5 kg/side.');
		expect(nextTargetText(gym, '2027-01-04', hammer.name, day[hammer.name], log)).toBe("Next time: 10 kg/hand. One more Moderate and it's time to increase.");
		expect(progressWorkout(gym, workoutForDate(gym, '2027-01-11'), log, {})?.exercises[0].last?.load).toBe('10 kg/side');
	});
	test('the weight used becomes the base, up or down, and a bare number keeps the unit', () => {
		expect(progressExercise(gym, '2027-01-11', hammer, { '2027-01-04': { exercises: { [hammer.name]: done('14') } } }, {}).load).toBe('14 kg/hand');
		expect(progressExercise(gym, '2027-01-11', hammer, { '2027-01-04': { exercises: { [hammer.name]: done('8 kg/hand') } } }, {}).load).toBe('8 kg/hand');
	});
	test('exercises without a load, and bodyweight ones', () => {
		const friday = workoutForDate(gym, '2027-01-08').workout!.exercises;
		const legCurl = friday.find((exercise) => !exercise.load)!, body = friday.find((exercise) => exercise.load === 'Bodyweight')!;
		const log: Log = { '2027-01-08': { exercises: { [legCurl.name]: { reps: 'Done', effort: 'easy' }, [body.name]: { load: 'Bodyweight', reps: 'Done', effort: 'easy' } } } };
		expect(nextTargetText(gym, '2027-01-08', legCurl.name, { reps: 'Done' }, log)).toBe('Tap Edit weights to add what you used.');
		expect(nextTargetText(gym, '2027-01-08', body.name, { reps: 'Done' }, log)).toBe('Next time: same target.');
		expect(progressExercise(gym, '2027-01-15', legCurl, { '2027-01-08': { exercises: { [legCurl.name]: done('30 kg', 'easy') } } }, {})).toMatchObject({ load: '30 kg', increase: { value: 30 } });
	});
	test('classes and daily checks are not gym sessions', () => {
		const log: Log = { '2027-01-06': { training: { 'activity-muay-lao-wednesday': true }, daily: { food: true } } };
		expect(hasGymLog(log['2027-01-06'])).toBe(false);
		expect([hasGymLog(undefined), hasGymLog({ note: 'x' })]).toEqual([false, true]);
		expect([trainingDone(byId('activity-muay-lao-wednesday'), '2027-01-06', log), trainingDone(gym, '2027-01-06', log)]).toEqual([true, false]);
	});
});

describe('texts', () => {
	test('week text runs Monday to Sunday in time order, with closures', () => {
		const text = buildWeekText(routine, '2026-12-28', false, {}, {});
		expect(text.startsWith('MAXON AGENDA · WEEK OF DEC 28, 2026 – JAN 3, 2027')).toBe(true);
		expect(text).toContain('6:30–7:30 AM  Gym · Arms & Shoulders');
		expect(text).toContain('    5. Dumbbell Lateral Raise — 4 kg/hand · 3 × 12');
		expect(text.slice(text.indexOf('FRIDAY, JAN 1'), text.indexOf('SATURDAY, JAN 2'))).toContain('Gym closed');
		expect(buildWeekText(routine, '2027-01-04', false, {}, {}).split('Maid comes')).toHaveLength(5);
	});
	test('training-only text drops everything else and marks rest days', () => {
		const text = buildWeekText(routine, '2026-12-21', true, {}, {});
		expect(text).toContain('THURSDAY, DEC 24\r\n6:30–7:30 AM  Gym · Chest & Shoulders\r\n    1. Barbell Bench Press — 65 kg total · 3 × 6');
		expect(text).toContain('SUNDAY, DEC 27\r\nRest day');
		expect(text).not.toContain('Breakfast');
	});
	test('the fitness report sums up a week from the log', () => {
		const log: Log = {
			'2027-01-04': { exercises: { 'EZ-Bar Biceps Curl': { load: '10 kg/side', reps: '3 × 8', effort: 'easy' } }, daily: { weight: 80.5 } },
			'2027-01-11': { exercises: { 'EZ-Bar Biceps Curl': { load: '12.5 kg/side', reps: '8, 8, 6', effort: 'easy', note: 'Last set slow' }, 'Hammer Curl': { load: '10 kg/hand', reps: '2 × 10/arm', effort: 'moderate' } }, note: 'Good energy', daily: { weight: 80, food: true } }
		};
		const text = buildFitnessReport(routine, '2027-01-11', '2027-01-17', log, {});
		for (const line of ['FITNESS REPORT · WEEK 2\r\nJan 11, 2027 – Jan 17, 2027', 'Gym sessions logged: 1 of 4', 'Exercises logged: 2 of 29', 'Ratings: 1 Easy, 1 Moderate, 0 not rated', 'Week before: 1 of 4 sessions, 1 of 29 exercises',
			'- Tuesday, Jan 12: Legs & Core (whole session)', '- EZ-Bar Biceps Curl (Mon): 10 kg/side to 12.5 kg/side (+2.5 kg)', '- EZ-Bar Biceps Curl (Mon): 12.5 kg/side, try 15 kg/side', '     Note: Last set slow', '  Session note: Good energy',
			'Body weight: 80 kg (−0.5 kg since Jan 4, 2027)', 'CLASSES: 0 of 2 done', '- Saturday, Jan 16: Muay Lao class · missed or not marked']) expect(text).toContain(line);
		const running = buildFitnessReport(routine, '2027-01-18', '2027-01-19', log, {});
		for (const line of ['Week in progress', 'coming up', 'today, not logged yet']) expect(running).toContain(line);
		const closed = buildFitnessReport(routine, '2026-12-28', '2027-01-03', log, {});
		expect(closed).toContain('Gym sessions logged: 0 of 2');
		expect(closed).not.toContain('- Thursday, Dec 31');
		expect(buildFitnessReport(routine, '2026-11-30', '2027-01-03', log, {})).toContain('No gym plan for this week.');
	});
	test('routine text lists times, days, workouts, classes and marks', () => {
		const text = buildRoutineText(routine, { '2027-01-11': { exercises: { 'EZ-Bar Biceps Curl': { load: '11 kg/side' } }, note: 'Strong' } });
		for (const line of ['MAXON AGENDA\r\nDaily schedule\r\nTimezone: Vientiane (Asia/Vientiane)', '6:30 AM - 7:30 AM  Gym\r\n  Days: Monday, Tuesday, Thursday, Friday', '9:30 PM - 6:00 AM (next day)  Sleep', 'Days: Every day', 'Americano (optional)',
			'Class: Conversation AI Slop Book\r\n    Room: 304\r\n    Days: Tuesday', 'THE OPERATIVE: from 2027-01-04', '      Logged 2027-01-11:\r\n        EZ-Bar Biceps Curl: 11 kg/side\r\n        Note: Strong', '    Quiz (Jan 9, 2027):\r\n      Student Three: 8/10\r\n      Student Four: —']) expect(text).toContain(line);
		expect(text.split('Every Monday: Arms & Shoulders')).toHaveLength(2);
		expect(text).not.toContain('Finish class');
	});
});

describe('art', () => {
	test('every picture exists in static/ and starts at the site root', () => {
		const maps = [activityArt, exerciseArt, muscleGroupArt].flatMap((map) => Object.values(map)).flatMap((art) => Object.values(art ?? {}));
		const paths = maps.filter((value): value is string => typeof value === 'string' && /\.(png|gif)$/.test(value));
		for (const icon of ['screens-off', 'finish', 'bag']) paths.push(kingdomFallbackArt('x', icon) ?? '', lockInFallbackArt('x', icon) ?? '');
		paths.push(kingdomFallbackArt('activity-gym', 'squat') ?? '', lockInFallbackArt('activity-gym', 'squat') ?? '');
		expect(paths.length).toBeGreaterThan(60);
		for (const path of paths) {
			expect(path).toMatch(/^\/icons\//);
			expect(existsSync(new URL(`../../../static${path}`, import.meta.url)), path).toBe(true);
		}
		expect(kingdomFallbackArt('activity-other', 'squat')).toBeUndefined();
	});
});

describe('validation', () => {
	const plan = (id: string, startDate: string, endDate?: string) => ({ id, startDate, endDate });
	test('plans may not overlap, and an ongoing plan ends when the next starts', () => {
		expect(planOverlap([plan('b', '2027-01-04'), plan('a', '2026-12-28', '2027-01-03')])).toBeNull();
		expect(planOverlap([plan('a', '2027-01-04'), plan('b', '2027-02-01')])).toBeNull();
		expect(planOverlap([plan('a', '2027-01-04'), plan('b', '2027-01-04')])).toBe('Workout plan dates must not overlap.');
		expect(planOverlap([plan('a', '2026-12-28', '2027-01-04'), plan('b', '2027-01-04')])).not.toBeNull();
	});
	test('plan forms', () => {
		const others = [plan('a', '2026-12-21', '2026-12-27'), plan('b', '2027-01-04')];
		expect(planErrors({ ...plan('b', '2026-12-28'), title: 'Week' }, others)).toEqual([]);
		expect(planErrors({ ...plan('c', '2026-12-25'), title: ' ' }, others)).toHaveLength(2);
		expect(planErrors({ ...plan('c', '2026-02-30'), title: 'Week' }, others)).toEqual(['Choose a valid start date.']);
		expect(planErrors({ ...plan('c', '2027-02-02', '2027-02-01'), title: 'Week' }, others)).toEqual(['A workout plan must end on or after its start date.']);
		expect(planErrors({ ...plan('c', '2027-02-02'), title: 'Week', workoutDays: [0], activityDays: [1, 2] }, others)).toEqual(['Dated gym sessions must match gym training days.']);
	});
	test('activity forms', () => {
		const good = { title: 'Gym', start: '06:30', end: '07:30', days: [1], icon: 'dumbbell', color: 'mint' };
		expect(activityErrors(good)).toEqual([]);
		expect(activityErrors({ ...good, start: '22:00:00', end: '06:00:00' })).toEqual([]);
		for (const bad of [{ start: '25:00' }, { end: '06:30' }, { days: [] }, { days: [7] }, { title: '' }, { icon: 'Bad Icon' }, { color: 'red' }]) expect(activityErrors({ ...good, ...bad })).toHaveLength(1);
	});
	test('class forms', () => {
		const good = { name: 'Class', days: [1], startDate: '2026-10-01', finalExamDate: '' };
		expect(courseErrors(good, [1, 2])).toEqual([]);
		for (const bad of [{ startDate: '2026-02-30' }, { finalExamDate: '2026-09-30' }, { days: [5] }, { days: [] }, { name: '' }, { lessons: [{ title: '', date: '2026-10-02' }] }]) expect(courseErrors({ ...good, ...bad }, [1, 2])).toHaveLength(1);
	});
});

test('a training day that only a plan has is still selected', () => {
	const workout = { muscleGroup: 'Legs', exercises: [{ name: 'Squat' }] };
	const gym = { workouts: {}, workoutPlans: [{ id: 'p', title: 'P', startDate: '2027-01-04', workouts: { wednesday: workout } }] } as unknown as Activity;
	expect(selectWorkout(gym, '2027-01-04')).toMatchObject({ date: '2027-01-06', status: 'dated', today: false });
});

test('the EZ-bar total counts both sides and the estimated bar', () => {
	expect(totalWeightText('EZ-Bar Biceps Curl', '12.5 kg/side')).toBe('Total weight: about 35 kg (2 × 12.5 kg + bar, estimated at 10 kg).');
	expect(totalWeightText('EZ-Bar Biceps Curl', undefined)).toBe('');
	expect(totalWeightText('Hammer Curl', '10 kg/hand')).toBe('');
});
