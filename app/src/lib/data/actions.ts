import type { Activity, Assignment, ExerciseEntry, ExerciseLogRow, Iso, Op, Student, WorkoutSessionRow } from '#lib/types.ts';
import { shiftDay } from '#lib/domain/dates.ts';
import { auth } from './auth.svelte.ts';
import { stableId } from './ids.ts';
import { store } from './store.svelte.ts';

type New<T> = Omit<T, 'user_id'>;
export const newId = (): string => crypto.randomUUID();

// The id for something with a natural key: the row that has it, or the same new id on every device.
// If that id belongs to a row renamed since, this must not overwrite it.
const idFor = (found: { id: string } | undefined, taken: { id: string }[], ...key: string[]) => {
	if (found) return found.id;
	const id = stableId(auth.user?.id ?? '', ...key);
	return taken.some((row) => row.id === id) ? newId() : id;
};
// The exercise's id, with the op that creates it when it is new.
export function exerciseFor(name: string): { id: string; ops: Op[] } {
	const { exercises } = store.tables, found = exercises.find((row) => row.name === name);
	const id = idFor(found, exercises, 'exercise', name);
	return { id, ops: found ? [] : [{ table: 'exercises', kind: 'upsert', rows: [{ id, name }] }] };
}
function sessionFor(iso: Iso): { row: New<WorkoutSessionRow>; found: boolean } {
	const { workout_sessions: sessions } = store.tables, found = sessions.find((row) => row.date === iso);
	return { row: found ?? { id: idFor(found, sessions, 'session', iso), date: iso, note: null }, found: !!found };
}
const text = (value: string | undefined) => value?.trim() || null;
function logRow(sessionId: string, exerciseId: string, entry: ExerciseEntry | null): New<ExerciseLogRow> | null {
	const { exercise_logs: logs } = store.tables;
	const values = { load: text(entry?.load), reps: text(entry?.reps), effort: entry?.effort ?? null, note: text(entry?.note) };
	if (!Object.values(values).some(Boolean)) return null;
	const found = logs.find((row) => row.session_id === sessionId && row.exercise_id === exerciseId);
	return { id: idFor(found, logs, 'log', sessionId, exerciseId), session_id: sessionId, exercise_id: exerciseId, ...values };
}

export function setExerciseLog(iso: Iso, name: string, entry: ExerciseEntry | null) {
	const session = sessionFor(iso), exercise = exerciseFor(name), row = logRow(session.row.id, exercise.id, entry);
	if (row) {
		store.commit([...exercise.ops, ...(session.found ? [] : [{ table: 'workout_sessions', kind: 'upsert', rows: [session.row] } as Op]), { table: 'exercise_logs', kind: 'upsert', rows: [row] }]);
		return;
	}
	const logs = store.tables.exercise_logs.filter((log) => log.session_id === session.row.id);
	const gone = logs.filter((log) => log.exercise_id === exercise.id);
	if (!gone.length) return;
	const empty = gone.length === logs.length && !session.row.note;
	store.commit([
		{ table: 'exercise_logs', kind: 'delete', rows: gone.map(({ id }) => ({ id })) },
		{ table: 'workout_sessions', kind: 'delete', rows: empty ? [{ id: session.row.id }] : [] }
	]);
}

// Replaces the whole session. With every field empty, the session is removed.
export function saveSession(iso: Iso, note: string, exercises: Record<string, ExerciseEntry>) {
	const session = sessionFor(iso), create: Op[] = [], rows: New<ExerciseLogRow>[] = [];
	for (const [name, entry] of Object.entries(exercises)) {
		const exercise = exerciseFor(name), row = logRow(session.row.id, exercise.id, entry);
		if (row) { rows.push(row); create.push(...exercise.ops); }
	}
	const kept = new Set(rows.map((row) => row.id)), empty = !text(note) && !rows.length;
	store.commit([
		...create,
		{ table: 'workout_sessions', kind: 'upsert', rows: empty ? [] : [{ ...session.row, note: text(note) }] },
		{ table: 'exercise_logs', kind: 'upsert', rows },
		{ table: 'exercise_logs', kind: 'delete', rows: store.tables.exercise_logs.filter((log) => log.session_id === session.row.id && !kept.has(log.id)).map(({ id }) => ({ id })) },
		{ table: 'workout_sessions', kind: 'delete', rows: empty && session.found ? [{ id: session.row.id }] : [] }
	]);
}

export function setTarget(iso: Iso, name: string, load: string | null) {
	const exercise = exerciseFor(name), key = { date: iso, exercise_id: exercise.id };
	if (text(load ?? '')) store.commit([...exercise.ops, { table: 'load_targets', kind: 'upsert', rows: [{ ...key, load: load!.trim() }] }]);
	else if (store.tables.load_targets.some((row) => row.date === iso && row.exercise_id === exercise.id)) store.commit([{ table: 'load_targets', kind: 'delete', rows: [key] }]);
}

export function setDaily(iso: Iso, patch: { food?: boolean; screens?: boolean; weight?: number | null; alcohol?: boolean }) {
	const found = store.tables.daily_checks.find((row) => row.date === iso);
	const row = {
		date: iso, food: patch.food ?? found?.food ?? false, screens: patch.screens ?? found?.screens ?? false,
		weight_kg: patch.weight === undefined ? found?.weight_kg ?? null : patch.weight || null,
		alcohol: (patch.alcohol ?? found?.alcohol) || null
	};
	if (row.food || row.screens || row.weight_kg || row.alcohol) store.commit([{ table: 'daily_checks', kind: 'upsert', rows: [row] }]);
	else if (found) store.commit([{ table: 'daily_checks', kind: 'delete', rows: [{ date: iso }] }]);
}

// The first alcohol-free day, or null to turn the counter off. Days with a drink are kept.
export function setAlcoholFreeSince(since: Iso | null) {
	const { timezone = 'Asia/Vientiane', timezone_label = 'Vientiane' } = store.tables.profiles[0] ?? {};
	store.commit([{ table: 'profiles', kind: 'upsert', rows: [{ timezone, timezone_label, alcohol_free_since: since }] }]);
}

// Restarts the counter after this day, or turns it off with null. A later day is a new drink, so earlier ones stay
// for the report. An earlier day is a correction, so the drinks after it go.
export function setLastDrink(day: Iso | null) {
	if (!day) { setAlcoholFreeSince(null); return; }
	for (const { date } of store.tables.daily_checks.filter((row) => row.alcohol && row.date > day)) setDaily(date, { alcohol: false });
	const since = store.routine?.alcoholFreeSince;
	if (since && day >= since) setDaily(day, { alcohol: true });
	else setAlcoholFreeSince(shiftDay(day, 1));
}

export function toggleTraining(activity: Activity, iso: Iso) {
	const key = { activity_id: activity.uuid, date: iso };
	const done = store.tables.activity_completions.some((row) => row.activity_id === activity.uuid && row.date === iso);
	store.commit([{ table: 'activity_completions', kind: done ? 'delete' : 'upsert', rows: [key] }]);
}

// Marks are keyed by student id. Rows left out are deleted, and their marks with them.
export function saveRoster(courseId: string, { students, assignments }: { students: Student[]; assignments: Assignment[] }) {
	const { tables } = store;
	const studentIds = new Set(students.map((row) => row.id)), assignmentIds = new Set(assignments.map((row) => row.id));
	const old = new Map(tables.marks.map((row) => [`${row.assignment_id}|${row.student_id}`, row.mark]));
	const marks = assignments.flatMap((assignment) => students.map((student) => ({ assignment_id: assignment.id, student_id: student.id, mark: assignment.marks[student.id] ?? '' })));
	const before = (row: (typeof marks)[number]) => old.get(`${row.assignment_id}|${row.student_id}`);
	const gone = (rows: { id: string; class_id: string }[], kept: Set<string>) => rows.filter((row) => row.class_id === courseId && !kept.has(row.id)).map(({ id }) => ({ id }));
	store.commit([
		{ table: 'students', kind: 'upsert', rows: students.map(({ id, name }, position) => ({ id, class_id: courseId, name: name.trim(), position })) },
		{ table: 'assignments', kind: 'upsert', rows: assignments.map(({ id, title, date }, position) => ({ id, class_id: courseId, title: title.trim(), date: date || null, position })) },
		{ table: 'students', kind: 'delete', rows: gone(tables.students, studentIds) },
		{ table: 'assignments', kind: 'delete', rows: gone(tables.assignments, assignmentIds) },
		{ table: 'marks', kind: 'delete', rows: marks.filter((row) => !row.mark && before(row) !== undefined).map(({ assignment_id, student_id }) => ({ assignment_id, student_id })) },
		{ table: 'marks', kind: 'upsert', rows: marks.filter((row) => row.mark && before(row) !== row.mark) }
	]);
}
