import type {
	Activity, Assignment, Course, DayLog, DayName, Exercise, ExerciseEntry, Log, Routine, Section, Tables, Targets, Workout, WorkoutPlan, Workouts
} from '#lib/types.ts';
import { shiftDay, weekdayOf, weekdays } from '#lib/domain/dates.ts';

type Filled<T> = { [K in keyof T]?: Exclude<T[K], null> };
// Empty columns are null in a row and simply absent in the domain shape.
const filled = <T extends object>(values: T): Filled<T> =>
	Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null && value !== undefined && value !== '')) as Filled<T>;
const groupBy = <T>(rows: T[], key: (row: T) => string) => Map.groupBy(rows, key);
const ordered = <T extends { position: number }>(rows: T[] | undefined) => [...(rows ?? [])].sort((a, b) => a.position - b.position);
const minutes = (time: string) => { const [hour, minute] = time.split(':').map(Number); return hour * 60 + minute; };

function assembleWorkouts(tables: Tables) {
	const names = new Map(tables.exercises.map((row) => [row.id, row.name]));
	const exercises = groupBy(tables.plan_exercises, (row) => row.workout_id);
	const days = groupBy(tables.plan_workouts, (row) => row.plan_id);
	return (planId: string): Workouts => Object.fromEntries((days.get(planId) ?? []).map((row): [DayName, Workout] => [weekdays[row.weekday], {
		...filled({ icon: row.icon, warmup: row.warmup, duration: row.duration, priority: row.priority }),
		...(row.optional && { optional: true }),
		muscleGroup: row.name,
		exercises: ordered(exercises.get(row.id)).map(({ exercise_id, load, change, sets, rest, transition, tip }): Exercise =>
			({ name: names.get(exercise_id) ?? 'Exercise', ...filled({ load, change, sets, rest, transition, tip }) }))
	}]));
}

export function assembleRoutine(tables: Tables): Routine {
	const profile = tables.profiles[0], food = tables.nutrition_content[0];
	const places = new Map(tables.places.map((row) => [row.id, { id: row.slug, name: row.name }]));
	const books = new Map(tables.books.map((row) => [row.id, { id: row.id, title: row.title, file: row.file_path, audio: row.audio }]));
	const closures = groupBy(tables.activity_closures, (row) => row.activity_id);
	const classes = groupBy(tables.classes, (row) => row.activity_id);
	const lessons = groupBy(tables.class_lessons, (row) => row.class_id);
	const students = groupBy(tables.students, (row) => row.class_id);
	const assignments = groupBy(tables.assignments, (row) => row.class_id);
	const marks = groupBy(tables.marks, (row) => row.assignment_id);
	const plans = groupBy(tables.workout_plans, (row) => row.activity_id);
	const activities = groupBy(tables.activities, (row) => row.section_id);
	const workoutsOf = assembleWorkouts(tables);

	const courses = (activityId: string): Course[] => ordered(classes.get(activityId)).map((row) => ({
		id: row.id, name: row.name, days: row.days, startDate: row.start_date,
		...filled({ room: row.room, finalExamDate: row.final_exam_date, book: row.book_id ? books.get(row.book_id) : null }),
		lessons: (lessons.get(row.id) ?? []).map(({ id, date, title }) => ({ id, date, title })).sort((a, b) => a.date.localeCompare(b.date)),
		students: ordered(students.get(row.id)).map(({ id, name }) => ({ id, name })),
		assignments: ordered(assignments.get(row.id)).map(({ id, title, date }): Assignment => ({
			id, title, ...filled({ date }), marks: Object.fromEntries((marks.get(id) ?? []).map((mark) => [mark.student_id, mark.mark]))
		}))
	}));

	const gym = (activityId: string): Pick<Activity, 'workouts' | 'workoutPlans'> => {
		const rows = plans.get(activityId);
		if (!rows) return {};
		const workoutPlans: WorkoutPlan[] = rows.filter((row) => row.start_date)
			.sort((a, b) => a.start_date!.localeCompare(b.start_date!))
			.map((row) => ({
				id: row.id, title: row.title, startDate: row.start_date!, ...filled({ endDate: row.end_date }),
				...(row.notes.length && { notes: row.notes }), workouts: workoutsOf(row.id)
			}));
		// A plan without an end date runs until the next plan starts, or indefinitely when it is the last one.
		workoutPlans.forEach((plan, index) => {
			const next = workoutPlans[index + 1];
			if (next) plan.endDate ??= shiftDay(next.startDate, -1);
		});
		const reference = rows.find((row) => !row.start_date);
		// Without a reference routine, the dated plans still say which weekdays have a session.
		const workouts: Workouts = reference ? workoutsOf(reference.id) : Object.fromEntries(
			workoutPlans.flatMap((plan) => Object.entries(plan.workouts)).map(([day, workout]) => [day, { ...workout, exercises: [] }]));
		return { workouts, ...(workoutPlans.length && { workoutPlans }) };
	};

	const sections = ordered(tables.sections).map((section): Section => ({
		uuid: section.id, id: section.slug, title: section.title,
		items: ordered(activities.get(section.id)).map((row): Activity => {
			const start = minutes(row.start_time), end = minutes(row.end_time), taught = courses(row.id);
			return {
				uuid: row.id, id: row.slug, title: row.title, sectionTitle: section.title, start, end: end < start ? end + 1440 : end,
				days: row.days, icon: row.icon, color: row.color, ...filled({ note: row.note, timeLabel: row.time_label, place: row.place_id ? places.get(row.place_id) : null }),
				optional: row.optional, showEnd: row.show_end, training: row.training, classDaysOnly: row.class_days_only, nowOnly: row.now_only,
				closedDates: (closures.get(row.id) ?? []).map((closure) => closure.date).sort(),
				...gym(row.id),
				...((taught.length || row.class_days_only) && { classes: taught })
			};
		})
	}));
	return {
		timezone: profile?.timezone ?? 'Asia/Vientiane', timezoneLabel: profile?.timezone_label ?? 'Vientiane',
		...(profile?.alcohol_free_since && { alcoholFreeSince: profile.alcohol_free_since }),
		maidDays: tables.maid_days.map((row) => row.date).sort(),
		holidays: tables.holidays.map(({ date, name }) => ({ date, name })).sort((a, b) => a.date.localeCompare(b.date)),
		plates: food?.plates ?? [], foodGroups: food?.food_groups ?? [], nutrition: food?.nutrition ?? [], sections
	};
}

export function assembleLog(tables: Tables): Log {
	const log: Log = {};
	const day = (iso: string): DayLog => (log[iso] ??= {});
	const names = new Map(tables.exercises.map((row) => [row.id, row.name]));
	const slugs = new Map(tables.activities.map((row) => [row.id, row.slug]));
	// Logged exercises have no order of their own, so they follow the plans.
	const weekdayByWorkout = new Map(tables.plan_workouts.map((row) => [row.id, row.weekday]));
	const planned = new Map(tables.plan_exercises.map((row) => [`${weekdayByWorkout.get(row.workout_id)} ${row.exercise_id}`, row.position]));
	const entries = groupBy(tables.exercise_logs, (row) => row.session_id);
	for (const session of tables.workout_sessions) {
		const weekday = weekdayOf(session.date), place = (id: string) => planned.get(`${weekday} ${id}`) ?? Infinity;
		const rows = (entries.get(session.id) ?? []).map((row) => ({ name: names.get(row.exercise_id) ?? '', place: place(row.exercise_id), row }))
			.filter(({ name }) => name)
			.sort((a, b) => (a.place === b.place ? a.name.localeCompare(b.name) : a.place - b.place));
		if (!session.note && !rows.length) continue;
		Object.assign(day(session.date), filled({ note: session.note }));
		if (rows.length) day(session.date).exercises = Object.fromEntries(rows.map(({ name, row }): [string, ExerciseEntry] =>
			[name, filled({ load: row.load, reps: row.reps, effort: row.effort, note: row.note })]));
	}
	for (const row of tables.activity_completions) {
		const slug = slugs.get(row.activity_id);
		if (slug) (day(row.date).training ??= {})[slug] = true;
	}
	for (const row of tables.daily_checks) if (row.food || row.screens || row.weight_kg || row.alcohol) day(row.date).daily = {
		...(row.food && { food: true }), ...(row.screens && { screens: true }), ...(row.alcohol && { alcohol: true }), ...filled({ weight: row.weight_kg })
	};
	return log;
}

export function assembleTargets(tables: Tables): Targets {
	const names = new Map(tables.exercises.map((row) => [row.id, row.name]));
	const targets: Targets = {};
	for (const row of tables.load_targets) {
		const name = names.get(row.exercise_id);
		if (name) (targets[row.date] ??= {})[name] = row.load;
	}
	return targets;
}
