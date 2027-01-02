import type { ActivityColor, AudioCd, DayLog, Effort, Iso, Log, Tables, Targets } from '#lib/types.ts';
import { isIso, weekdays } from '#lib/domain/dates.ts';
import { stableId } from './ids.ts';
import { emptyTables } from './tables.ts';

// ---- Version 1's files ----
type V1Exercise = string | { name: string; load?: string; change?: string; sets?: string; rest?: string; transition?: string; tip?: string };
type V1Workouts = Record<string, { name?: string; muscleGroup?: string; icon?: string; warmup?: string; duration?: string; priority?: string; optional?: boolean; exercises: V1Exercise[] }>;
interface V1Class { name: string; room?: string; days?: string[]; startDate: Iso; finalExamDate?: Iso; lessons?: { date: Iso; title: string }[] }
interface V1Item {
	id: string; title: string; start: string; end: string; days?: string[]; icon: string; color: ActivityColor; note?: string; timeLabel?: string; place?: string;
	optional?: boolean; showEnd?: boolean; training?: boolean; classDaysOnly?: boolean; nowOnly?: boolean; closedDates?: Iso[];
	workouts?: V1Workouts; workoutPlans?: { title: string; startDate: Iso; endDate?: Iso; notes?: string[]; workouts: V1Workouts }[]; classes?: V1Class[];
}
export interface V1Schedule {
	timezone: string; timezoneLabel: string; maidDays?: Iso[]; holidays?: { date: Iso; name: string }[];
	plates?: Tables['nutrition_content'][number]['plates']; foodGroups?: Tables['nutrition_content'][number]['food_groups'];
	nutrition?: Tables['nutrition_content'][number]['nutrition']; sections: { id: string; title: string; items: V1Item[] }[];
}
type V1Roster = string[] | { students: string[]; activities?: { title: string; date?: Iso; marks?: Record<string, string> }[] };
export type V1Students = Record<string, V1Roster>;
export type V1Places = { id: string; name: string }[];
export type V1Books = { class: string; room?: string; file: string; audio?: { title: string; tracks: (string | { file: string; page?: string })[] }[] }[];
export interface V1Files { schedule: V1Schedule; students?: V1Students; places?: V1Places; books?: V1Books; workoutLog?: Log; targets?: Targets }

const names = { routineStudents: 'students', routinePlaces: 'places', routineBooks: 'books', routineWorkoutLog: 'workoutLog' } as const;
export type V1Part = keyof V1Files;

// Reads schedule.json or one of the private "window.x = {...};" files. Nothing in the file is run:
// comments and trailing commas are dropped outside of strings, and the rest must be JSON.
export function parseV1File(text: string): { part: V1Part; value: unknown } {
	const keepStrings = (pattern: string, source: string) => source.replace(new RegExp(`("(?:\\\\.|[^"\\\\])*")|${pattern}`, 'g'), (_, string) => string ?? '');
	const source = keepStrings(',(?=\\s*[}\\]])', keepStrings('/\\*[\\s\\S]*?\\*/|//[^\\n]*', text.replace(/^\uFEFF/, ''))).trim();
	const assignment = /^(?:window|globalThis)\.(\w+)\s*=\s*([\s\S]*?);?$/.exec(source);
	const part: V1Part | undefined = assignment ? names[assignment[1] as keyof typeof names] : 'schedule';
	let value: unknown;
	try { value = JSON.parse(assignment ? assignment[2] : source); } catch { throw new Error('This file could not be read. Use the files exactly as version 1 saved them.'); }
	const list = Array.isArray(value), object = !!value && typeof value === 'object' && !list;
	const valid = part === 'schedule' ? object && Array.isArray((value as V1Schedule).sections) : part === 'places' || part === 'books' ? list : object;
	if (!part || !valid) throw new Error('This is not one of the version 1 files.');
	return { part, value };
}

const need = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
const bookTitle = (path: string) => path.split('/').at(-1)!.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim() || path;

// Turns version 1's files into complete rows for restore_backup. Every id comes from the user and the item's own key,
// so importing the same files again gives the same rows.
export function importV1({ schedule, students = {}, places = [], books = [], workoutLog = {}, targets = {} }: V1Files, userId: string): { tables: Tables; warnings: string[] } {
	const tables = emptyTables(), warnings: string[] = [];
	const owned = { user_id: userId }, id = (...key: (string | number)[]) => stableId(userId, ...key);
	need(Array.isArray(schedule?.sections) && schedule.sections.length, 'schedule.json has no sections.');
	const checkDate = (date: unknown, where: string) => need(isIso(date), `${where} has a date that is not a real YYYY-MM-DD date.`);
	const dayNumbers = (days: string[] | undefined, fallback: number[], where: string) => {
		const numbers = days?.map((day) => (weekdays as string[]).indexOf(day)) ?? fallback;
		need(numbers.length && !numbers.includes(-1), `${where} needs weekday names for its days.`);
		return numbers;
	};
	const exerciseIds = new Map<string, string>();
	const exerciseId = (name: string) => {
		let found = exerciseIds.get(name);
		if (!found) {
			exerciseIds.set(name, (found = id('exercise', name)));
			tables.exercises.push({ ...owned, id: found, name });
		}
		return found;
	};

	tables.profiles.push({ ...owned, timezone: schedule.timezone, timezone_label: schedule.timezoneLabel, alcohol_free_since: null });
	tables.nutrition_content.push({ ...owned, plates: schedule.plates ?? [], food_groups: schedule.foodGroups ?? [], nutrition: schedule.nutrition ?? [] });
	const once = <T>(rows: T[], key: (row: T) => string) => [...new Map(rows.map((row) => [key(row), row])).values()];
	for (const { date, name } of once(schedule.holidays ?? [], (row) => row.date)) { checkDate(date, 'A holiday'); tables.holidays.push({ ...owned, date, name }); }
	for (const date of new Set(schedule.maidDays)) { checkDate(date, 'A maid day'); tables.maid_days.push({ ...owned, date }); }
	for (const place of places) tables.places.push({ ...owned, id: id('place', place.id), slug: place.id, name: place.name });
	const placeIds = new Map(tables.places.map((row) => [row.slug, row.id]));

	const bookIds = books.map((book) => {
		const audio: AudioCd[] = (book.audio ?? []).map((cd) => ({ title: cd.title, tracks: cd.tracks.map((track) => (typeof track === 'string' ? { file: track } : track)) }));
		// Two rooms can share one book.
		const bookId = id('book', book.file, JSON.stringify(audio));
		if (!tables.books.some((row) => row.id === bookId)) tables.books.push({ ...owned, id: bookId, title: bookTitle(book.file), file_path: book.file, audio });
		return bookId;
	});
	const usedBooks = new Set<number>(), usedRosters = new Set<string>();

	const addPlan = (activityId: string, key: string, plan: { title: string; startDate?: Iso; endDate?: Iso; notes?: string[]; workouts: V1Workouts }) => {
		const planId = id('plan', activityId, key);
		tables.workout_plans.push({ ...owned, id: planId, activity_id: activityId, title: plan.title, start_date: plan.startDate ?? null, end_date: plan.endDate ?? null, notes: plan.notes ?? [] });
		for (const [day, workout] of Object.entries(plan.workouts)) {
			const weekday = (weekdays as string[]).indexOf(day), workoutId = id('workout', planId, day);
			need(weekday >= 0 && Array.isArray(workout?.exercises), `"${plan.title}" needs an exercise list on a valid weekday.`);
			tables.plan_workouts.push({
				...owned, id: workoutId, plan_id: planId, weekday, name: workout.name ?? workout.muscleGroup ?? '', icon: text(workout.icon), warmup: text(workout.warmup),
				duration: text(workout.duration), priority: text(workout.priority), optional: workout.optional ?? false
			});
			workout.exercises.forEach((entry, position) => {
				const { name, load, change, sets, rest, transition, tip } = typeof entry === 'string' ? { name: entry } as Exclude<V1Exercise, string> : entry;
				tables.plan_exercises.push({
					...owned, id: id('planned', workoutId, position), workout_id: workoutId, exercise_id: exerciseId(name), position,
					load: text(load), change: text(change), sets: text(sets), rest: text(rest), transition: text(transition), tip: text(tip)
				});
			});
		}
	};
	const addClass = (activityId: string, course: V1Class, position: number, activityDays: number[]) => {
		const classId = id('class', activityId, position), label = course.room ? `${course.name} (${course.room})` : course.name;
		checkDate(course.startDate, label);
		if (course.finalExamDate) checkDate(course.finalExamDate, label);
		// "Class name (room)" narrows a roster to one room when the same class runs in several.
		const rosterKey = [label, course.name].find((key) => Object.hasOwn(students, key));
		const roster = rosterKey === undefined ? undefined : students[rosterKey];
		if (rosterKey !== undefined) usedRosters.add(rosterKey);
		const book = books.findIndex((entry) => entry.class === course.name && (entry.room === undefined || entry.room === course.room));
		if (book >= 0) usedBooks.add(book);
		tables.classes.push({
			...owned, id: classId, activity_id: activityId, book_id: bookIds[book] ?? null, name: course.name, room: text(course.room), days: dayNumbers(course.days, activityDays, label),
			start_date: course.startDate, final_exam_date: course.finalExamDate ?? null, position
		});
		(course.lessons ?? []).forEach((lesson, index) => {
			checkDate(lesson.date, label);
			tables.class_lessons.push({ ...owned, id: id('lesson', classId, index), class_id: classId, date: lesson.date, title: lesson.title });
		});
		const pupils = (Array.isArray(roster) ? roster : roster?.students ?? []).map((name, index) => ({ ...owned, id: id('student', classId, index), class_id: classId, name, position: index }));
		tables.students.push(...pupils);
		const work = Array.isArray(roster) ? [] : roster?.activities ?? [];
		work.forEach(({ title, date, marks = {} }, index) => {
			const assignmentId = id('assignment', classId, index);
			if (date) checkDate(date, label);
			tables.assignments.push({ ...owned, id: assignmentId, class_id: classId, title, date: date || null, position: index });
			for (const [name, mark] of Object.entries(marks)) {
				const owners = pupils.filter((pupil) => pupil.name === name);
				if (!owners.length) warnings.push(`${label}: a mark in "${title}" is for a student who is not on the list. It was left out.`);
				if (mark) tables.marks.push(...owners.map((pupil) => ({ ...owned, assignment_id: assignmentId, student_id: pupil.id, mark })));
			}
		});
	};

	const activityIds = new Map<string, string>();
	schedule.sections.forEach((section, sectionPosition) => {
		const sectionId = id('section', section.id);
		tables.sections.push({ ...owned, id: sectionId, slug: section.id, title: section.title, position: sectionPosition });
		section.items.forEach((item, position) => {
			const activityId = id('activity', item.id), days = dayNumbers(item.days, [0, 1, 2, 3, 4, 5, 6], `"${item.title}"`);
			need(!activityIds.has(item.id), `Two activities share the id "${item.id}".`);
			activityIds.set(item.id, activityId);
			tables.activities.push({
				...owned, id: activityId, section_id: sectionId, place_id: placeIds.get(item.place ?? '') ?? null, slug: item.id, title: item.title, start_time: item.start, end_time: item.end,
				days, icon: item.icon, color: item.color, note: text(item.note), time_label: text(item.timeLabel), optional: item.optional ?? false, show_end: item.showEnd ?? false,
				training: item.training ?? false, class_days_only: item.classDaysOnly ?? false, now_only: item.nowOnly ?? false, position
			});
			for (const date of new Set(item.closedDates)) { checkDate(date, `"${item.title}"`); tables.activity_closures.push({ ...owned, activity_id: activityId, date }); }
			if (item.workouts) addPlan(activityId, 'reference', { title: 'Reference routine', workouts: item.workouts });
			for (const plan of item.workoutPlans ?? []) {
				checkDate(plan.startDate, `"${plan.title}"`);
				addPlan(activityId, plan.startDate, plan);
			}
			item.classes?.forEach((course, index) => addClass(activityId, course, index, days));
		});
	});
	const places_ = new Set(schedule.sections.flatMap((section) => section.items.map((item) => item.place)).filter((place) => place && !placeIds.has(place)));
	if (places_.size && places.length) warnings.push(`${places_.size === 1 ? 'One place' : `${places_.size} places`} used in schedule.json ${places_.size === 1 ? 'is' : 'are'} not in places.js. Those activities have no place.`);
	const unusedRosters = Object.keys(students).filter((key) => !usedRosters.has(key));
	if (unusedRosters.length) warnings.push(`No class in schedule.json matches these student lists, so they were left out: ${unusedRosters.join(', ')}.`);
	const unusedBooks = books.filter((_, index) => !usedBooks.has(index));
	if (unusedBooks.length) warnings.push(`No class in schedule.json matches these books: ${unusedBooks.map((book) => (book.room ? `${book.class} (${book.room})` : book.class)).join(', ')}.`);

	for (const [date, entry] of Object.entries(workoutLog as Record<Iso, DayLog>)) {
		if (!entry) continue;
		checkDate(date, 'The workout log');
		const exercises = Object.entries(entry.exercises ?? {}).map(([name, done]) => ({
			name, load: text(done.load), reps: text(done.reps), effort: (['easy', 'moderate'].includes(done.effort ?? '') ? done.effort : null) as Effort | null, note: text(done.note)
		})).filter((row) => row.load || row.reps || row.effort || row.note);
		if (text(entry.note) || exercises.length) {
			const sessionId = id('session', date);
			tables.workout_sessions.push({ ...owned, id: sessionId, date, note: text(entry.note) });
			for (const { name, ...row } of exercises) tables.exercise_logs.push({ ...owned, id: id('log', sessionId, exerciseId(name)), session_id: sessionId, exercise_id: exerciseId(name), ...row });
		}
		for (const [slug, done] of Object.entries(entry.training ?? {})) {
			const activityId = activityIds.get(slug);
			if (done && activityId) tables.activity_completions.push({ ...owned, activity_id: activityId, date });
			else if (done) warnings.push(`The workout log for ${date} marks "${slug}" as done, but schedule.json has no such activity.`);
		}
		const weight = Number(entry.daily?.weight) || null, valid = weight !== null && weight >= 30 && weight <= 300;
		if (weight && !valid) warnings.push(`The body weight on ${date} is not between 30 and 300 kg. It was left out.`);
		if (entry.daily?.food || entry.daily?.screens || valid) tables.daily_checks.push({
			...owned, date, food: !!entry.daily?.food, screens: !!entry.daily?.screens, weight_kg: valid ? Math.round(weight * 10) / 10 : null, alcohol: null
		});
	}
	for (const [date, loads] of Object.entries(targets)) for (const [name, load] of Object.entries(loads)) if (load) tables.load_targets.push({ ...owned, date, exercise_id: exerciseId(name), load });
	return { tables, warnings };
}
