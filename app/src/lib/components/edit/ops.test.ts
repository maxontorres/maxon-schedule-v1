import { describe, expect, it } from 'vitest';
import { primaryKeys, tableNames, type Op, type Tables } from '#lib/types.ts';
import { planOverlap } from '#lib/domain/validate.ts';
import * as ops from './ops.ts';

const user_id = 'u';
let count = 0;
const newId = () => `new-${++count}`;
const activity = (id: string, position: number, extra = {}) => ({
	user_id, id, section_id: 's1', place_id: null, slug: `activity-${id}`, title: id, start_time: '09:00:00', end_time: '10:00:00', days: [1, 2],
	icon: 'free', color: 'amber' as const, note: null, time_label: null, optional: false, show_end: false, training: false, class_days_only: false, now_only: false, position, ...extra
});
const planExercise = (id: string, workout_id: string, exercise_id: string, position: number) => ({
	user_id, id, workout_id, exercise_id, position, load: '10 kg', change: '+2 kg', sets: '3 × 8', rest: '90 s', transition: null, tip: null
});
const workout = (id: string, weekday: number) => ({ user_id, id, plan_id: 'p1', weekday, name: `Day ${weekday}`, icon: 'flex', warmup: null, duration: null, priority: null, optional: false });
function tables(): Tables {
	const empty = Object.fromEntries(tableNames.map((name) => [name, []])) as unknown as Tables;
	return {
		...empty,
		places: [{ user_id, id: 'pl', slug: 'hall', name: 'Hall' }],
		sections: [{ user_id, id: 's1', slug: 'phase-1', title: 'Day', position: 0 }],
		activities: [activity('a', 0), activity('b', 1, { start_time: '11:00:00' }), activity('gym', 2, { icon: 'dumbbell', start_time: '12:00:00', place_id: 'pl' })],
		activity_closures: [{ user_id, activity_id: 'a', date: '2030-01-07' }],
		activity_completions: [{ user_id, activity_id: 'a', date: '2030-01-08' }],
		classes: ['c1', 'c2'].map((id, position) => ({ user_id, id, activity_id: 'a', book_id: null, name: id, room: null, days: [1], start_date: '2030-01-07', final_exam_date: null, position })),
		class_lessons: [{ user_id, id: 'l1', class_id: 'c1', date: '2030-01-07', title: 'Unit 1' }],
		students: [{ user_id, id: 'st1', class_id: 'c1', name: 'Test One', position: 0 }, { user_id, id: 'st2', class_id: 'c2', name: 'Test Two', position: 0 }],
		assignments: [{ user_id, id: 'as1', class_id: 'c1', title: 'Quiz', date: null, position: 0 }],
		marks: [{ user_id, assignment_id: 'as1', student_id: 'st1', mark: 'A' }],
		exercises: [{ user_id, id: 'e1', name: 'Test Curl' }, { user_id, id: 'e2', name: 'Test Press' }],
		workout_plans: [{ user_id, id: 'p1', activity_id: 'gym', title: 'Block', start_date: '2030-01-07', end_date: '2030-01-13', notes: ['This week only'] }],
		plan_workouts: [workout('w2', 2), workout('w1', 1)],
		plan_exercises: [planExercise('x2', 'w1', 'e2', 1), planExercise('x1', 'w1', 'e1', 0), planExercise('x3', 'w2', 'e1', 0)]
	};
}
type AnyRow = Record<string, unknown>;
const names = (list: Op[]) => list.map((op) => `${op.kind} ${op.table}`);
const rows = (list: Op[], table: string, kind = 'upsert') => (list.find((op) => op.table === table && op.kind === kind)?.rows ?? []) as AnyRow[];

/** Applies ops one by one and checks foreign keys after each, as the database does. */
const parents: [string, string, string][] = [
	['activities', 'section_id', 'sections'], ['activities', 'place_id', 'places'], ['classes', 'activity_id', 'activities'],
	['activity_closures', 'activity_id', 'activities'], ['activity_completions', 'activity_id', 'activities'],
	['class_lessons', 'class_id', 'classes'], ['students', 'class_id', 'classes'], ['assignments', 'class_id', 'classes'],
	['marks', 'assignment_id', 'assignments'], ['marks', 'student_id', 'students'], ['workout_plans', 'activity_id', 'activities'],
	['plan_workouts', 'plan_id', 'workout_plans'], ['plan_exercises', 'workout_id', 'plan_workouts'], ['plan_exercises', 'exercise_id', 'exercises']
];
function apply(before: Tables, list: Op[]): Tables {
	const after = structuredClone(before) as unknown as Record<string, AnyRow[]>;
	for (const op of list) {
		const keys = primaryKeys[op.table].filter((key) => key !== 'user_id');
		for (const row of op.rows as AnyRow[]) {
			const at = after[op.table].findIndex((old) => keys.every((key) => old[key] === row[key]));
			if (op.kind === 'delete') after[op.table].splice(at, 1);
			else if (at < 0) after[op.table].push({ user_id, ...row });
			else after[op.table][at] = { user_id, ...row };
		}
		for (const [child, key, parent] of parents)
			for (const row of after[child]) if (row[key] !== null) expect(after[parent].some((item) => item.id === row[key]), `${child}.${key} after ${op.kind} ${op.table}`).toBe(true);
	}
	return after as unknown as Tables;
}

describe('activities', () => {
	it('swaps neighbours when moving and stops at the ends', () => {
		const list = ops.moveActivity(tables(), 'b', -1);
		expect(ops.sectionActivities(apply(tables(), list), 's1').map((row) => row.id)).toEqual(['b', 'a', 'gym']);
		expect(rows(list, 'activities')).toHaveLength(2);
		expect(ops.moveActivity(tables(), 'a', -1)).toEqual([]);
		expect(ops.moveActivity(tables(), 'gym', 1)).toEqual([]);
	});
	const draft = (extra = {}): ops.ActivityDraft => ({
		id: 'n', section_id: 's1', place_id: '', title: ' Café Time ', start_time: '10:00', end_time: '10:30', days: [2, 1], icon: 'coffee', color: 'amber', note: ' ',
		optional: false, show_end: false, now_only: false, training: false, class_days_only: false, closures: ['2030-01-07', '', '2030-01-07'], ...extra
	});
	it('puts a new activity before the next later one, with a slug from its title', () => {
		const after = apply(tables(), ops.saveActivity(tables(), draft()));
		expect(ops.sectionActivities(after, 's1').map((row) => [row.id, row.position])).toEqual([['a', 0], ['n', 1], ['b', 2], ['gym', 3]]);
		expect(after.activities.find((row) => row.id === 'n')).toMatchObject({ slug: 'activity-cafe-time', title: 'Café Time', note: null, days: [1, 2] });
		expect(after.activity_closures.filter((row) => row.activity_id === 'n')).toHaveLength(1);
	});
	it('keeps the slug and position when renamed, and removes dropped closed dates', () => {
		const after = apply(tables(), ops.saveActivity(tables(), draft({ id: 'a', title: 'Renamed', closures: ['2030-02-01'] })));
		expect(after.activities.find((row) => row.id === 'a')).toMatchObject({ slug: 'activity-a', title: 'Renamed', position: 0 });
		expect(after.activity_closures.map((row) => row.date)).toEqual(['2030-02-01']);
	});
	it('makes unique slugs, also for titles without latin letters', () => {
		expect(ops.slugFor('Gym!', 'activity-', ['activity-gym', 'activity-gym-2'])).toBe('activity-gym-3');
		expect(ops.slugFor('ຍິມ', 'activity-', [])).toBe('activity-item');
	});
	it('deletes an activity with its classes, plans and dates, children first', () => {
		const start = tables();
		start.workout_plans[0].activity_id = 'a';
		const after = apply(start, ops.deleteActivity(start, 'a'));
		for (const table of ['activity_closures', 'activity_completions', 'classes', 'class_lessons', 'students', 'assignments', 'marks', 'workout_plans', 'plan_workouts', 'plan_exercises'] as const) expect(after[table], table).toEqual([]);
		expect(after.exercises).toHaveLength(2);
		expect(ops.activityLoss(tables(), 'a')).toBe('the class c1 (1 student: Test One, 1 mark for Quiz and 1 lesson), the class c2 (1 student: Test Two), 1 closed date and 1 day marked done');
		expect(ops.activityLoss(tables(), 'b')).toBe('');
	});
	it('reports days that running classes and plans still use', () => {
		const dayName = (day: number) => `day ${day}`;
		expect(ops.dayConflicts(tables(), 'gym', [1], '2030-01-10', dayName)).toEqual(['The workout plan "Block" still uses day 2. Change that first.']);
		expect(ops.dayConflicts(tables(), 'gym', [1], '2030-01-14', dayName)).toEqual([]);
		expect(ops.dayConflicts(tables(), 'a', [2], '2030-01-10', dayName)).toHaveLength(2);
	});
});

describe('classes', () => {
	it('deletes one class with its roster and marks only', () => {
		const list = ops.deleteClass(tables(), 'c1');
		expect(names(list)).toEqual(['delete marks', 'delete assignments', 'delete students', 'delete class_lessons', 'delete classes']);
		expect(rows(list, 'marks', 'delete')).toEqual([{ assignment_id: 'as1', student_id: 'st1' }]);
		expect(apply(tables(), list).students.map((row) => row.id)).toEqual(['st2']);
	});
	it('adds a class after the others, with an empty exam as pending', () => {
		const list = ops.saveClass(tables(), {
			id: 'c3', activity_id: 'a', book_id: '', name: ' New term ', room: '', days: [2, 1], start_date: '2030-03-04', final_exam_date: '',
			lessons: [{ id: 'l2', date: '2030-03-04', title: 'Start' }, { id: 'l3', date: '', title: '' }]
		});
		expect(rows(list, 'classes')).toEqual([{ id: 'c3', activity_id: 'a', book_id: null, name: 'New term', room: null, days: [1, 2], start_date: '2030-03-04', final_exam_date: null, position: 2 }]);
		expect(rows(list, 'class_lessons')).toHaveLength(1);
	});
});

describe('workout plans', () => {
	it('copies a plan under new ids, without the old changes and notes', () => {
		const copy = ops.copyPlan(tables(), 'p1', '2030-01-14', newId)!;
		expect(copy).toMatchObject({ title: 'Block', start_date: '2030-01-14', end_date: '', notes: '' });
		expect(copy.workouts.map((day) => [day.weekday, day.exercises.map((exercise) => exercise.name)])).toEqual([[1, ['Test Curl', 'Test Press']], [2, ['Test Curl']]]);
		const after = apply(tables(), ops.savePlan(tables(), copy, newId));
		expect([after.workout_plans.length, after.plan_workouts.length, after.plan_exercises.length, after.exercises.length]).toEqual([2, 4, 6, 2]);
		expect(after.plan_exercises.filter((row) => row.id.startsWith('new-')).every((row) => row.change === null && row.load === '10 kg')).toBe(true);
		expect(ops.planDraft(after, 'p1')).toEqual(ops.planDraft(tables(), 'p1'));
	});
	it('points a renamed exercise at another or one new row, never renaming the shared one', () => {
		const draft = ops.planDraft(tables(), 'p1')!;
		draft.workouts[0].exercises[0].name = 'test press ';
		draft.workouts[0].exercises[1].name = 'Test Row';
		draft.workouts[1].exercises[0].name = 'test row';
		const list = ops.savePlan(tables(), draft, newId), created = rows(list, 'exercises');
		expect(created).toEqual([{ id: expect.any(String), name: 'Test Row' }]);
		const after = apply(tables(), list);
		expect(after.exercises.slice(0, 2)).toEqual(tables().exercises);
		expect(Object.fromEntries(after.plan_exercises.map((row) => [row.id, row.exercise_id]))).toEqual({ x1: 'e2', x2: created[0].id, x3: created[0].id });
	});
	it('reorders exercises and drops removed days, deletes before upserts', () => {
		const draft = ops.planDraft(tables(), 'p1')!;
		draft.workouts[0].exercises.reverse();
		draft.workouts.pop();
		const list = ops.savePlan(tables(), draft, newId);
		expect(names(list)).toEqual(['delete plan_exercises', 'delete plan_workouts', 'upsert workout_plans', 'upsert plan_workouts', 'upsert plan_exercises']);
		expect(ops.planDraft(apply(tables(), list), 'p1')!.workouts.map((day) => day.exercises.map((exercise) => exercise.id))).toEqual([['x2', 'x1']]);
	});
	it('finds the plan whose dates clash, and lets a new plan end an open one', () => {
		const open = { id: 'o', startDate: '2030-01-07', endDate: null }, closed = { id: 'k', startDate: '2030-01-07', endDate: '2030-01-20' };
		const draft = { id: 'd', startDate: '2030-01-14', endDate: null };
		expect(ops.clashingPlan(draft, [open], planOverlap)).toBeUndefined();
		expect(ops.clashingPlan<{ id: string; startDate: string; endDate: string | null }>(draft, [closed], planOverlap)).toBe(closed);
	});
});

describe('dates and places', () => {
	it('saves only changed dates', () => {
		const start = { ...tables(), holidays: [{ user_id, date: '2030-01-01', name: 'New Year' }, { user_id, date: '2030-05-01', name: 'Labour Day' }], maid_days: [{ user_id, date: '2030-01-02' }] };
		const list = ops.saveDates(start, [{ date: '2030-01-01', name: 'New Year' }, { date: '2030-05-02', name: 'Labour Day' }, { date: '', name: '' }], ['2030-01-02', '2030-01-09']);
		expect(list).toEqual([
			{ table: 'holidays', kind: 'delete', rows: [{ user_id, date: '2030-05-01' }] },
			{ table: 'holidays', kind: 'upsert', rows: [{ date: '2030-05-02', name: 'Labour Day' }] },
			{ table: 'maid_days', kind: 'upsert', rows: [{ date: '2030-01-09' }] }
		]);
	});
	it('clears a removed place from its activities first', () => {
		const after = apply(tables(), ops.savePlaces(tables(), [{ id: 'new', name: 'Hall' }]));
		expect(after.places).toEqual([{ user_id, id: 'new', slug: 'hall-2', name: 'Hall' }]);
		expect(after.activities.every((row) => row.place_id === null)).toBe(true);
	});
});
