// Makes the local test user demo@example.com / demo-password-1: the public schedule.json with invented places, students and logs.
import { readFileSync } from 'node:fs';
import { importV1 } from '../../src/lib/data/importV1.ts';
import { freshUser } from './local.mjs';

const schedule = JSON.parse(readFileSync(new URL('../../fixtures/v1/schedule.json', import.meta.url), 'utf8'));
const items = schedule.sections.flatMap((section) => section.items);
const invented = ['Alba Finch', 'Bruno Hale', 'Cora Lind', 'Dario Penn', 'Edda Quill', 'Felix Rowe', 'Greta Stone', 'Hugo Vale'];
const students = Object.fromEntries(items.flatMap((item) => item.classes ?? []).map((course, index) => [
	course.room ? `${course.name} (${course.room})` : course.name,
	{ students: invented.slice(index % 3), activities: [{ title: 'Quiz 1', date: '2026-12-28', marks: Object.fromEntries(invented.slice(index % 3, 6).map((name, place) => [name, `${6 + place % 5}/10`])) }, { title: 'Homework', marks: {} }] }
]));
const places = [...new Set(items.map((item) => item.place).filter(Boolean))].map((id) => ({ id, name: `Demo ${id}` }));
const gym = items.find((item) => item.workoutPlans), [plan] = gym.workoutPlans;
const date = plan.startDate, day = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][new Date(date).getUTCDay()];
const exercises = Object.fromEntries((plan.workouts[day]?.exercises ?? []).slice(0, 3).map(({ name, load, sets }) => [name, { load, reps: sets, effort: 'easy' }]));
const workoutLog = { [date]: { ...(Object.keys(exercises).length && { exercises, note: 'Demo session' }), daily: { food: true, weight: 80.5 } } };

const user = await freshUser('demo@example.com', 'demo-password-1');
const { tables, warnings } = importV1({ schedule, places, students, workoutLog }, user.id);
const { error } = await user.db.rpc('restore_backup', { payload: tables });
if (error) throw error;
console.log('demo@example.com is ready:', Object.entries(tables).map(([name, rows]) => `${name} ${rows.length}`).join(', '), warnings);
