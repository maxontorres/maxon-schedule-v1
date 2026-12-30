// Turns the edit screens' drafts into store ops. Pure: tables in, ops out.
import { primaryKeys } from '#lib/types.ts';
import type { ActivityColor, ActivityRow, ExerciseRow, Iso, Op, PlanExerciseRow, PlanWorkoutRow, TableName, Tables, WorkoutPlanRow } from '#lib/types.ts';

export interface ActivityDraft {
	id: string; section_id: string; place_id: string; title: string; start_time: string; end_time: string; days: number[];
	icon: string; color: ActivityColor; note: string; optional: boolean; show_end: boolean; now_only: boolean;
	training: boolean; class_days_only: boolean; closures: Iso[];
}
export interface LessonDraft { id: string; date: Iso; title: string }
export interface ClassDraft {
	id: string; activity_id: string; book_id: string; name: string; room: string; days: number[];
	start_date: Iso; final_exam_date: Iso; lessons: LessonDraft[];
}
export interface ExerciseDraft { id: string; name: string; load: string; change: string; sets: string; rest: string; transition: string; tip: string }
export interface WorkoutDraft {
	id: string; weekday: number; name: string; icon: string; warmup: string; duration: string; priority: string;
	optional: boolean; exercises: ExerciseDraft[];
}
export interface PlanDraft {
	id: string; activity_id: string; title: string; dated: boolean; start_date: Iso; end_date: Iso; notes: string; workouts: WorkoutDraft[];
}

type Row<T extends TableName> = Omit<Tables[T][number], 'user_id'>;
type NewId = () => string;

const upsert = <T extends TableName>(table: T, rows: Row<T>[]) => (rows.length ? [{ table, kind: 'upsert', rows } as unknown as Op] : []);
const remove = <T extends TableName>(table: T, rows: Partial<Tables[T][number]>[]) =>
	rows.length
		? [{ table, kind: 'delete', rows: rows.map((row) => Object.fromEntries(primaryKeys[table].filter((key) => row[key] !== undefined).map((key) => [key, row[key]]))) } as Op]
		: [];
const textOrNull = (value: string) => value.trim() || null;
const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position;
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const listed = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`);
/** Monday first, as the app's weeks run. */
export const byWeekday = (a: number, b: number) => ((a + 6) % 7) - ((b + 6) % 7);

export function slugFor(title: string, prefix: string, taken: string[]): string {
	const words = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
	const base = prefix + (words || 'item');
	let slug = base;
	for (let n = 2; taken.includes(slug); n++) slug = `${base}-${n}`;
	return slug;
}

// ---- Which activities hold plans or classes ----
export const isGym = (tables: Tables, activity: ActivityRow) =>
	activity.icon === 'dumbbell' || tables.workout_plans.some((plan) => plan.activity_id === activity.id);
export const isTeaching = (tables: Tables, activity: ActivityRow) =>
	activity.icon === 'book' || activity.class_days_only || tables.classes.some((course) => course.activity_id === activity.id);

// ---- Activities ----
export const sectionActivities = (tables: Tables, sectionId: string) =>
	tables.activities.filter((activity) => activity.section_id === sectionId).sort(byPosition);

/** Rows whose position differs from their place in the list. */
function renumber(rows: ActivityRow[]): ActivityRow[] {
	return rows.flatMap((row, position) => (row.position === position ? [] : [{ ...row, position }]));
}

export function moveActivity(tables: Tables, id: string, by: -1 | 1): Op[] {
	const activity = tables.activities.find((row) => row.id === id);
	if (!activity) return [];
	const rows = sectionActivities(tables, activity.section_id);
	const from = rows.findIndex((row) => row.id === id), to = from + by;
	if (to < 0 || to >= rows.length) return [];
	rows.splice(to, 0, ...rows.splice(from, 1));
	return upsert('activities', renumber(rows));
}

export function saveActivity(tables: Tables, draft: ActivityDraft): Op[] {
	const existing = tables.activities.find((row) => row.id === draft.id);
	const { closures, ...fields } = draft;
	const row = {
		...existing, ...fields,
		title: draft.title.trim(), note: textOrNull(draft.note), place_id: draft.place_id || null,
		days: [...draft.days].sort(),
		slug: existing?.slug ?? slugFor(draft.title, 'activity-', tables.activities.map((activity) => activity.slug)),
		time_label: existing?.time_label ?? null,
		position: existing?.position ?? 0
	} as ActivityRow;
	let changed = [row];
	if (existing?.section_id !== row.section_id) {
		// The day lists activities in section order, so a new one goes before the first later one on a shared day.
		const rows = sectionActivities(tables, row.section_id);
		const next = rows.findIndex((other) => other.start_time.slice(0, 5) > row.start_time && other.days.some((day) => row.days.includes(day)));
		rows.splice(next < 0 ? rows.length : next, 0, row);
		row.position = rows.indexOf(row);
		changed = [row, ...renumber(rows)];
	}
	const dates = [...new Set(closures.filter(Boolean))];
	const before = tables.activity_closures.filter((closure) => closure.activity_id === row.id);
	return [
		...remove('activity_closures', before.filter((closure) => !dates.includes(closure.date))),
		...upsert('activities', changed),
		...upsert('activity_closures', dates.filter((date) => !before.some((closure) => closure.date === date)).map((date) => ({ activity_id: row.id, date })))
	];
}

/** Current or coming classes and plans that still need a weekday the draft drops. */
export function dayConflicts(tables: Tables, activityId: string, days: number[], today: Iso, dayName: (day: number) => string): string[] {
	const message = (what: string, used: number[]) =>
		used.filter((day) => !days.includes(day)).sort(byWeekday).map((day) => `${what} still uses ${dayName(day)}. Change that first.`);
	const running = tables.workout_plans.filter((plan) => plan.activity_id === activityId && planRuns(tables, plan, today));
	return [
		...tables.classes.filter((course) => course.activity_id === activityId && (course.final_exam_date ?? today) >= today).flatMap((course) => message(course.name, course.days)),
		...running.flatMap((plan) => message(`The workout plan "${plan.title}"`, tables.plan_workouts.filter((workout) => workout.plan_id === plan.id).map((workout) => workout.weekday)))
	];
}
// A dated plan runs until its own end, or until the next plan starts.
function planRuns(tables: Tables, plan: WorkoutPlanRow, today: Iso): boolean {
	if (!plan.start_date) return false;
	if (plan.end_date) return plan.end_date >= today;
	return !tables.workout_plans.some((row) => row.activity_id === plan.activity_id && row.start_date && row.start_date > plan.start_date! && row.start_date <= today);
}

export function deleteActivity(tables: Tables, id: string): Op[] {
	const own = (row: { activity_id: string }) => row.activity_id === id;
	return [
		...remove('activity_completions', tables.activity_completions.filter(own)),
		...plansOps(tables, tables.workout_plans.filter(own).map((plan) => plan.id)),
		...classesOps(tables, tables.classes.filter(own).map((course) => course.id)),
		...remove('activity_closures', tables.activity_closures.filter(own)),
		...remove('activities', [{ id }])
	];
}

/** What deleting an activity takes with it, or '' when nothing. */
export function activityLoss(tables: Tables, id: string): string {
	const own = (row: { activity_id: string }) => row.activity_id === id;
	const courses = tables.classes.filter(own), plans = tables.workout_plans.filter(own);
	const closures = tables.activity_closures.filter(own).length, done = tables.activity_completions.filter(own).length;
	const parts = [
		...courses.map((course) => {
			const loss = classLoss(tables, course.id);
			return `the class ${course.name}${loss ? ` (${loss})` : ''}`;
		}),
		...(plans.length ? [plural(plans.length, 'workout plan')] : []),
		...(closures ? [plural(closures, 'closed date')] : []),
		...(done ? [plural(done, 'day marked done', 'days marked done')] : [])
	];
	return listed(parts);
}

// ---- Classes ----
export function saveClass(tables: Tables, draft: ClassDraft): Op[] {
	const existing = tables.classes.find((row) => row.id === draft.id);
	const { lessons, ...fields } = draft;
	const siblings = tables.classes.filter((course) => course.activity_id === draft.activity_id);
	const kept = lessons.filter((lesson) => lesson.date || lesson.title.trim());
	return [
		...remove('class_lessons', tables.class_lessons.filter((row) => row.class_id === draft.id && !kept.some((lesson) => lesson.id === row.id))),
		...upsert('classes', [{
			...fields, name: draft.name.trim(), room: textOrNull(draft.room), book_id: draft.book_id || null,
			days: [...draft.days].sort(), final_exam_date: draft.final_exam_date || null,
			position: existing?.position ?? Math.max(-1, ...siblings.map((course) => course.position)) + 1
		}]),
		...upsert('class_lessons', kept.map((lesson) => ({ ...lesson, title: lesson.title.trim(), class_id: draft.id })))
	];
}

function classesOps(tables: Tables, ids: string[]): Op[] {
	const own = (row: { class_id: string }) => ids.includes(row.class_id);
	const students = tables.students.filter(own), assignments = tables.assignments.filter(own);
	return [
		...remove('marks', tables.marks.filter((mark) => students.some((row) => row.id === mark.student_id) || assignments.some((row) => row.id === mark.assignment_id))),
		...remove('assignments', assignments),
		...remove('students', students),
		...remove('class_lessons', tables.class_lessons.filter(own)),
		...remove('classes', ids.map((id) => ({ id })))
	];
}
export const deleteClass = (tables: Tables, id: string) => classesOps(tables, [id]);

export function classLoss(tables: Tables, id: string): string {
	const students = tables.students.filter((row) => row.class_id === id).sort(byPosition);
	const assignments = tables.assignments.filter((row) => row.class_id === id).sort(byPosition);
	const lessons = tables.class_lessons.filter((row) => row.class_id === id).length;
	const marks = (assignmentId: string) => tables.marks.filter((mark) => mark.assignment_id === assignmentId).length;
	return listed([
		...(students.length ? [`${plural(students.length, 'student')}: ${students.map((student) => student.name).join(', ')}`] : []),
		...assignments.map((assignment) => `${plural(marks(assignment.id), 'mark')} for ${assignment.title}`),
		...(lessons ? [plural(lessons, 'lesson')] : [])
	]);
}

// ---- Workout plans ----
export const newExercise = (newId: NewId): ExerciseDraft => ({ id: newId(), name: '', load: '', change: '', sets: '', rest: '', transition: '', tip: '' });
export const newWorkout = (weekday: number, newId: NewId): WorkoutDraft => ({
	id: newId(), weekday, name: '', icon: '', warmup: '', duration: '', priority: '', optional: false, exercises: [newExercise(newId)]
});

export function planDraft(tables: Tables, planId: string): PlanDraft | null {
	const plan = tables.workout_plans.find((row) => row.id === planId);
	if (!plan) return null;
	const names = new Map(tables.exercises.map((row) => [row.id, row.name]));
	return {
		id: plan.id, activity_id: plan.activity_id, title: plan.title, dated: !!plan.start_date,
		start_date: plan.start_date ?? '', end_date: plan.end_date ?? '', notes: plan.notes.join('\n'),
		workouts: tables.plan_workouts.filter((row) => row.plan_id === planId).sort((a, b) => byWeekday(a.weekday, b.weekday)).map((workout) => ({
			id: workout.id, weekday: workout.weekday, name: workout.name, icon: workout.icon ?? '', warmup: workout.warmup ?? '',
			duration: workout.duration ?? '', priority: workout.priority ?? '', optional: workout.optional,
			exercises: tables.plan_exercises.filter((row) => row.workout_id === workout.id).sort(byPosition).map((row) => ({
				id: row.id, name: names.get(row.exercise_id) ?? '', load: row.load ?? '', change: row.change ?? '', sets: row.sets ?? '',
				rest: row.rest ?? '', transition: row.transition ?? '', tip: row.tip ?? ''
			}))
		}))
	};
}

/** A new open-ended plan with the same workouts. Changes and plan notes describe the old week, so they start empty. */
export function copyPlan(tables: Tables, planId: string, startDate: Iso, newId: NewId): PlanDraft | null {
	const source = planDraft(tables, planId);
	return source && {
		...source, id: newId(), dated: true, start_date: startDate, end_date: '', notes: '',
		workouts: source.workouts.map((workout) => ({
			...workout, id: newId(), exercises: workout.exercises.map((exercise) => ({ ...exercise, id: newId(), change: '' }))
		}))
	};
}

/** Finds the row for each name, ignoring case, or makes one. Existing rows are never renamed: logs point at them. */
export function exerciseIds(names: string[], exercises: ExerciseRow[], idForNew: (name: string) => string) {
	const key = (name: string) => name.trim().toLowerCase();
	const ids = new Map(exercises.map((row) => [key(row.name), row.id]));
	const created: Row<'exercises'>[] = [];
	for (const name of names) {
		if (ids.has(key(name))) continue;
		const row = { id: idForNew(name.trim()), name: name.trim() };
		ids.set(key(name), row.id);
		created.push(row);
	}
	const exact = new Map(exercises.map((row) => [row.name, row.id]));
	return { idOf: (name: string) => exact.get(name.trim()) ?? ids.get(key(name))!, created };
}

export function savePlan(tables: Tables, draft: PlanDraft, idForNew: (name: string) => string): Op[] {
	const { idOf, created } = exerciseIds(draft.workouts.flatMap((workout) => workout.exercises.map((exercise) => exercise.name)), tables.exercises, idForNew);
	const workouts: Row<'plan_workouts'>[] = draft.workouts.map((workout) => ({
		id: workout.id, plan_id: draft.id, weekday: workout.weekday, name: workout.name.trim(), icon: textOrNull(workout.icon),
		warmup: textOrNull(workout.warmup), duration: textOrNull(workout.duration), priority: textOrNull(workout.priority), optional: workout.optional
	}));
	const exercises: Row<'plan_exercises'>[] = draft.workouts.flatMap((workout) => workout.exercises.map((exercise, position) => ({
		id: exercise.id, workout_id: workout.id, exercise_id: idOf(exercise.name), position,
		load: textOrNull(exercise.load), change: textOrNull(exercise.change), sets: textOrNull(exercise.sets),
		rest: textOrNull(exercise.rest), transition: textOrNull(exercise.transition), tip: textOrNull(exercise.tip)
	})));
	const { workouts: oldWorkouts, exercises: oldExercises } = planRows(tables, [draft.id]);
	const gone = <T extends { id: string }>(before: T[], after: { id: string }[]) => before.filter((row) => !after.some((kept) => kept.id === row.id));
	return [
		...remove('plan_exercises', gone(oldExercises, exercises)),
		...remove('plan_workouts', gone(oldWorkouts, workouts)),
		...upsert('exercises', created),
		...upsert('workout_plans', [{
			id: draft.id, activity_id: draft.activity_id, title: draft.title.trim(),
			start_date: draft.dated ? draft.start_date : null, end_date: (draft.dated && draft.end_date) || null,
			notes: draft.notes.split('\n').map((line) => line.trim()).filter(Boolean)
		}]),
		...upsert('plan_workouts', workouts),
		...upsert('plan_exercises', exercises)
	];
}

function planRows(tables: Tables, planIds: string[]): { workouts: PlanWorkoutRow[]; exercises: PlanExerciseRow[] } {
	const workouts = tables.plan_workouts.filter((row) => planIds.includes(row.plan_id));
	return { workouts, exercises: tables.plan_exercises.filter((row) => workouts.some((workout) => workout.id === row.workout_id)) };
}
function plansOps(tables: Tables, ids: string[]): Op[] {
	const { workouts, exercises } = planRows(tables, ids);
	return [...remove('plan_exercises', exercises), ...remove('plan_workouts', workouts), ...remove('workout_plans', ids.map((id) => ({ id })))];
}
export const deletePlan = (tables: Tables, id: string) => plansOps(tables, [id]);

// ---- Holidays, maid days and places ----
export function saveDates(tables: Tables, holidays: { date: Iso; name: string }[], maidDays: Iso[]): Op[] {
	const named = holidays.filter((holiday) => holiday.date || holiday.name.trim()).map(({ date, name }) => ({ date, name: name.trim() }));
	const maid = [...new Set(maidDays.filter(Boolean))];
	return [
		...remove('holidays', tables.holidays.filter((row) => !named.some((holiday) => holiday.date === row.date))),
		...remove('maid_days', tables.maid_days.filter((row) => !maid.includes(row.date))),
		...upsert('holidays', named.filter((holiday) => !tables.holidays.some((row) => row.date === holiday.date && row.name === holiday.name))),
		...upsert('maid_days', maid.filter((date) => !tables.maid_days.some((row) => row.date === date)).map((date) => ({ date })))
	];
}

export function savePlaces(tables: Tables, draft: { id: string; name: string }[]): Op[] {
	const kept = draft.filter((place) => place.name.trim());
	const gone = tables.places.filter((row) => !kept.some((place) => place.id === row.id));
	const slugs = tables.places.map((row) => row.slug);
	const changed = kept.flatMap((place) => {
		const existing = tables.places.find((row) => row.id === place.id), name = place.name.trim();
		if (existing?.name === name) return [];
		const slug = existing?.slug ?? slugFor(name, '', slugs);
		slugs.push(slug);
		return [{ ...existing, id: place.id, slug, name }];
	});
	return [
		...upsert('activities', tables.activities.filter((row) => gone.some((place) => place.id === row.place_id)).map((row) => ({ ...row, place_id: null }))),
		...remove('places', gone),
		...upsert('places', changed)
	];
}

/** The first plan whose dates clash with the draft's, by the domain's own overlap rule. */
export function clashingPlan<T extends { id: string; startDate: Iso; endDate?: Iso | null }>(draft: T, others: T[], overlap: (plans: T[]) => string | null): T | undefined {
	return others.find((other) => other.id !== draft.id && overlap([other, draft]));
}
