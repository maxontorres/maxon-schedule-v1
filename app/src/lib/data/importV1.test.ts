import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { primaryKeys, tableNames } from '#lib/types.ts';
import { assembleLog, assembleRoutine, assembleTargets } from './assemble.ts';
import { importV1, parseV1File, type V1Files, type V1Schedule } from './importV1.ts';
import { rowKey } from './tables.ts';

const user = '00000000-0000-4000-8000-000000000001';
const schedule = JSON.parse(readFileSync('fixtures/v1/schedule.json', 'utf8')) as V1Schedule;
const small: V1Schedule = {
	timezone: 'Asia/Vientiane', timezoneLabel: 'Vientiane', maidDays: ['2027-01-04'], holidays: [{ date: '2027-01-01', name: 'New Year' }],
	sections: [{ id: 'phase-day', title: 'Day', items: [
		{ id: 'activity-gym', title: 'Gym', start: '17:00', end: '18:00', days: ['monday', 'wednesday'], icon: 'dumbbell', color: 'amber', place: 'gym', closedDates: ['2027-01-06'],
			workouts: { monday: { name: 'Push', exercises: ['Press'] } },
			workoutPlans: [
				{ title: 'Week 2', startDate: '2027-01-11', workouts: { monday: { name: 'Push', optional: true, exercises: [{ name: 'Fly', load: '10 kg/side' }, { name: 'Press', sets: '3 × 8' }] } } },
				{ title: 'Week 1', startDate: '2027-01-04', notes: ['Go easy'], workouts: { monday: { muscleGroup: 'Push', exercises: ['Press'] } } }
			] },
		{ id: 'activity-teach', title: 'Teaching', start: '18:00', end: '20:00', days: ['monday', 'friday'], icon: 'book', color: 'blue', classes: [
			{ name: 'Level 1', room: '1', startDate: '2027-01-04', days: ['monday'], lessons: [{ date: '2027-01-11', title: 'Unit 1' }] },
			{ name: 'Level 1', room: '2', startDate: '2027-01-04', finalExamDate: '2027-03-01' },
			{ name: 'Level 1', room: '3', startDate: '2027-01-04' }
		] },
		{ id: 'activity-dance', title: 'Dance', start: '20:00', end: '21:00', icon: 'glove', color: 'mint', training: true },
		{ id: 'activity-sleep', title: 'Sleep', start: '22:00', end: '06:00', icon: 'moon', color: 'lavender' }
	] }]
};

test('reads the private files as data, never as code', () => {
	expect(parseV1File('// Private\nwindow.routineStudents = {\n "A // b, }": ["O\\"ne", "Two",], // note\n};\n')).toEqual({ part: 'students', value: { 'A // b, }': ['O"ne', 'Two'] } });
	expect(parseV1File('\uFEFF{"sections": []}').part).toBe('schedule');
	expect(parseV1File('/* list */ window.routinePlaces = [{"id": "gym", "name": "Gym"}]').part).toBe('places');
	for (const text of ['window.routineStudents = {"a": alert(1)}', 'window.other = {}', '[]', 'window.routineBooks = {}', 'alert(1)', '{"sections": 1}']) expect(() => parseV1File(text)).toThrow();
	for (const file of ['students', 'places', 'books', 'workout-log']) expect(() => parseV1File(readFileSync(`fixtures/v1/${file}.example.js`, 'utf8'))).not.toThrow();
});

test('imports every part of version 1', () => {
	const input: V1Files = {
		schedule: small, places: [{ id: 'gym', name: 'Iron Hall' }],
		students: { 'Level 1': ['Ann', 'Bob'], 'Level 1 (2)': { students: ['Cy'], activities: [{ title: 'Quiz', date: '2027-01-08', marks: { Cy: '9/10', Zed: '1' } }, { title: 'Talk', marks: { Cy: '' } }] }, Gone: ['Dee'] },
		books: [{ class: 'Level 1', room: '1', file: 'books/one two.pdf', audio: [{ title: 'CD 1', tracks: ['books/1.mp3', { file: 'books/2.mp3', page: '4' }] }] }, { class: 'Level 1', file: 'books/other.pdf' }],
		workoutLog: { '2027-01-11': { note: 'Good', exercises: { Press: { reps: '8, 8' }, Fly: { load: '12.5 kg/side', reps: '8', effort: 'easy' }, Empty: {} }, training: { 'activity-dance': true }, daily: { food: true, weight: 80.44 } }, '2027-01-12': { exercises: {} } },
		targets: { '2027-01-18': { Fly: '15 kg/side' } }
	};
	const { tables, warnings } = importV1(input, user);
	expect(importV1(input, user)).toEqual({ tables, warnings });
	expect(warnings).toHaveLength(2);
	const routine = assembleRoutine(tables), [gym, teaching, dance, sleep] = routine.sections[0].items;
	expect(gym.place).toEqual({ id: 'gym', name: 'Iron Hall' });
	expect(gym.days).toEqual([1, 3]);
	expect(gym.closedDates).toEqual(['2027-01-06']);
	expect(gym.workouts).toEqual({ monday: { muscleGroup: 'Push', exercises: [{ name: 'Press' }] } });
	expect(gym.workoutPlans!.map(({ title, startDate, endDate, notes }) => ({ title, startDate, endDate, notes }))).toEqual([
		{ title: 'Week 1', startDate: '2027-01-04', endDate: '2027-01-10', notes: ['Go easy'] }, { title: 'Week 2', startDate: '2027-01-11', endDate: undefined, notes: undefined }]);
	expect(gym.workoutPlans![1].workouts.monday).toEqual({ muscleGroup: 'Push', optional: true, exercises: [{ name: 'Fly', load: '10 kg/side' }, { name: 'Press', sets: '3 × 8' }] });
	const [one, two, three] = teaching.classes!;
	expect([one, two, three].map((course) => course.students.map((student) => student.name))).toEqual([['Ann', 'Bob'], ['Cy'], ['Ann', 'Bob']]);
	expect(one.students[0].id).not.toBe(three.students[0].id);
	expect([one, two, three].map((course) => course.book?.file)).toEqual(['books/one two.pdf', 'books/other.pdf', 'books/other.pdf']);
	expect(one.book?.audio[0].tracks).toEqual([{ file: 'books/1.mp3' }, { file: 'books/2.mp3', page: '4' }]);
	expect(one.days).toEqual([1]);
	expect(one.lessons).toMatchObject([{ date: '2027-01-11', title: 'Unit 1' }]);
	expect(two).toMatchObject({ days: [1, 5], finalExamDate: '2027-03-01' });
	expect(two.assignments).toMatchObject([{ title: 'Quiz', date: '2027-01-08', marks: { [two.students[0].id]: '9/10' } }, { title: 'Talk', marks: {} }]);
	expect(dance.classes).toBeUndefined();
	expect([sleep.start, sleep.end]).toEqual([1320, 1800]);
	expect(sleep.days).toEqual([0, 1, 2, 3, 4, 5, 6]);
	const log = assembleLog(tables);
	expect(log).toEqual({ '2027-01-11': {
		note: 'Good', exercises: { Fly: { load: '12.5 kg/side', reps: '8', effort: 'easy' }, Press: { reps: '8, 8' } }, training: { 'activity-dance': true }, daily: { food: true, weight: 80.4 }
	} });
	expect(Object.keys(log['2027-01-11'].exercises!)).toEqual(['Fly', 'Press']);
	expect(assembleTargets(tables)).toEqual({ '2027-01-18': { Fly: '15 kg/side' } });
});

test('imports the real schedule with unique ids', () => {
	const { tables } = importV1({ schedule }, user), routine = assembleRoutine(tables);
	for (const name of tableNames) {
		const keys = tables[name].map((row) => rowKey(name, row));
		expect(new Set(keys).size, name).toBe(keys.length);
		expect(tables[name].every((row) => primaryKeys[name].every((column) => (row as Record<string, unknown>)[column])), name).toBe(true);
	}
	expect(routine.sections.map((section) => [section.id, section.items.map((item) => item.id)])).toEqual(schedule.sections.map((section) => [section.id, section.items.map((item) => item.id)]));
	expect(tables.classes).toHaveLength(schedule.sections.flatMap((section) => section.items.flatMap((item) => item.classes ?? [])).length);
	expect(routine.plates).toEqual(schedule.plates);
});
test('refuses a schedule with a bad date or day', () => {
	const change = (item: object): V1Schedule => ({ ...small, sections: [{ ...small.sections[0], items: [{ ...small.sections[0].items[2], ...item }] }] });
	expect(() => importV1({ schedule: change({ days: ['funday'] }) }, user)).toThrow('weekday');
	expect(() => importV1({ schedule: change({ closedDates: ['2027-02-30'] }) }, user)).toThrow('real');
	expect(() => importV1({ schedule: { ...small, sections: [] } }, user)).toThrow('no sections');
});
