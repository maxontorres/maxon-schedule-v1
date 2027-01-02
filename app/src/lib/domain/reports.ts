import type { Activity, Effort, Exercise, ExerciseEntry, Food, Iso, Log, Routine, Targets, Workout } from '#lib/types.ts';
import { alcoholFree, dayCount, drinkDays } from './alcohol.ts';
import { dayNameOf, dayTitle, formatClassDate, formatWeekTextDate, shiftDay, weekdayOf, weekdays, weekNumber } from './dates.ts';
import { activeCourses, allActivities, closedOnDate, formatExamDate, formatScheduleTime, holidayName, offOnDate, routineTimeLabel } from './schedule.ts';
import {
	effortLabels, formatLoad, hasGymLog, parseLoad, planDates, progressExercise, progressWorkout, raiseLoad, stepsFor, stepText, trainingDone, workoutForDate,
	type ProgressExercise
} from './workouts.ts';

const mondayFirst = [1, 2, 3, 4, 5, 6, 0];
const joinParts = (parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ');
const effortLabel = (effort: Effort | undefined) => effort && effortLabels[effort];
const resultText = (result: ExerciseEntry) => joinParts([result.load, result.reps, effortLabel(result.effort), result.note]);
const weekFrom = (monday: Iso) => [0, 1, 2, 3, 4, 5, 6].map((offset) => shiftDay(monday, offset));

export function foodFacts(food: Food): string {
	return joinParts([food.kcal && `${food.kcal} kcal`, food.protein && `${food.protein} protein`, food.note]);
}
function exerciseText(exercise: Exercise): string {
	const load = exercise.load && `${exercise.load}${exercise.change ? ` (${exercise.change})` : ''}`;
	const details = joinParts([load, exercise.sets, exercise.rest && `rest ${exercise.rest}`, exercise.transition && `before next ${exercise.transition}`]);
	return `${exercise.name}${details ? ` — ${details}` : ''}${exercise.tip ? `. ${exercise.tip}` : ''}`;
}

// The whole routine as plain text, for the download.
export function buildRoutineText(routine: Routine, log: Log): string {
	const lines = ['MAXON AGENDA', 'Daily schedule', `Timezone: ${routine.timezoneLabel} (${routine.timezone})`, ''];
	if (routine.holidays.length) lines.push('Holidays:', ...routine.holidays.map((holiday) => `  ${formatClassDate(holiday.date)}: ${holiday.name}`), '');
	if (routine.maidDays.length) lines.push(`Maid comes: ${routine.maidDays.map(formatClassDate).join('; ')}`, '');
	for (const section of routine.sections) {
		lines.push(section.title.toUpperCase(), '-'.repeat(section.title.length), '');
		for (const item of section.items) if (!item.nowOnly) lines.push(...activityLines(item, log), '');
	}
	if (routine.plates.length) {
		lines.push('PLATES (cooked weights)');
		for (const plate of routine.plates) {
			lines.push(`${plate.title}${plate.total ? ` (${plate.total})` : ''}`, ...plate.parts.map((part) => `- ${part.name}: ${part.amount}`));
		}
		lines.push('');
	}
	for (const group of routine.foodGroups) {
		lines.push(`SWAPS: ${group.title.toUpperCase()}`);
		if (group.note) lines.push(group.note);
		lines.push(...group.items.map((food) => `- ${joinParts([food.name, food.amount, foodFacts(food)])}`), '');
	}
	for (const group of routine.nutrition) lines.push(group.title.toUpperCase(), ...group.items.map((line) => `- ${line}`), '');
	return lines.join('\r\n');
}
function activityLines(item: Activity, log: Log): string[] {
	const dayList = (days: number[]) => mondayFirst.filter((day) => days.includes(day)).map((day) => dayTitle(weekdays[day])).join(', ');
	const lines = [`${formatScheduleTime(item.start)} - ${formatScheduleTime(item.end)}${item.end >= 1440 ? ' (next day)' : ''}  ${item.title}${item.optional ? ' (optional)' : ''}`];
	lines.push(`  Days: ${item.days.length === 7 ? 'Every day' : dayList(item.days)}`);
	if (item.note) lines.push(`  ${item.note}`);
	if (item.closedDates.length) lines.push(`  Closed: ${item.closedDates.map(formatClassDate).join('; ')}`);
	if (item.place) lines.push(`  Place: ${item.place.name}`);
	if (item.workoutPlans?.length) lines.push('  REFERENCE ROUTINE (undated targets)');
	for (const day of mondayFirst.map((index) => weekdays[index])) {
		const workout = item.workouts?.[day];
		if (!workout || (!workout.muscleGroup && !workout.exercises.length)) continue;
		lines.push(`  ${dayTitle(day)}: ${workout.muscleGroup}${workout.optional ? ' (optional)' : ''}`);
		workout.exercises.forEach((exercise, index) => lines.push(`    ${index + 1}. ${exerciseText(exercise)}`));
	}
	for (const plan of item.workoutPlans || []) {
		lines.push(`  ${plan.title}: ${planDates(plan)}`);
		const addLog = (iso: Iso, workout: Workout, heading: string) => {
			const done = log[iso];
			if (!hasGymLog(done)) return;
			lines.push(`      ${heading}:`);
			for (const exercise of workout.exercises) {
				const result = done.exercises?.[exercise.name];
				if (result) lines.push(`        ${exercise.name}: ${resultText(result)}`);
			}
			if (done.note) lines.push(`        Note: ${done.note}`);
		};
		// An ongoing plan has no last date, so its week is listed once, with every logged date under its day.
		for (let iso = plan.startDate, last = plan.endDate || shiftDay(plan.startDate, 6); iso <= last; iso = shiftDay(iso, 1)) {
			const day = dayNameOf(iso), workout = plan.workouts[day];
			if (!workout) continue;
			lines.push(`    ${plan.endDate ? `${dayTitle(day)} ${iso}` : `Every ${dayTitle(day)}`}: ${workout.muscleGroup}`);
			if (workout.warmup) lines.push(`      Warm-up: ${workout.warmup}`);
			if (workout.duration) lines.push(`      Estimated duration: ${workout.duration}`);
			workout.exercises.forEach((exercise, index) => lines.push(`      ${index + 1}. ${exerciseText(exercise)}`));
			if (workout.priority) lines.push(`      ${workout.priority}`);
			if (plan.endDate) addLog(iso, workout, 'Logged');
			else for (const date of Object.keys(log).sort()) if (date >= plan.startDate && dayNameOf(date) === day) addLog(date, workout, `Logged ${date}`);
		}
		for (const note of plan.notes || []) lines.push(`    ${note}`);
	}
	for (const course of item.classes || []) {
		lines.push(`  Class: ${course.name}`);
		if (course.room) lines.push(`    Room: ${course.room}`);
		lines.push(`    Days: ${dayList(course.days)}`, `    Starts: ${formatClassDate(course.startDate)}`, `    Final exam: ${formatExamDate(course)}`);
		for (const lesson of course.lessons) lines.push(`    Activity (${formatClassDate(lesson.date)}): ${lesson.title}`);
		if (course.students.length) lines.push('    Students:', ...course.students.map((student, index) => `      ${index + 1}. ${student.name}`));
		for (const assignment of course.assignments) {
			lines.push(
				`    ${assignment.title}${assignment.date ? ` (${formatClassDate(assignment.date)})` : ''}:`,
				...course.students.map((student) => `      ${student.name}: ${assignment.marks[student.id] || '—'}`)
			);
		}
	}
	return lines;
}

// One week as plain text, Monday to Sunday: each day's activities in time order, with that day's workout.
export function buildWeekText(routine: Routine, monday: Iso, trainingOnly: boolean, log: Log, targets: Targets): string {
	const range = `${formatClassDate(monday)} – ${formatClassDate(shiftDay(monday, 6))}`;
	const lines = [`MAXON AGENDA · ${trainingOnly ? 'TRAINING · ' : ''}WEEK OF ${range.toUpperCase()}`, `Times: ${routine.timezoneLabel}`, ''];
	const items = allActivities(routine).filter((item) => !item.nowOnly && (!trainingOnly || item.workouts || item.training)).sort((a, b) => a.start - b.start);
	for (const iso of weekFrom(monday)) {
		lines.push(formatWeekTextDate(iso).toUpperCase());
		if (!trainingOnly && holidayName(routine, iso)) lines.push(`Holiday: ${holidayName(routine, iso)}`);
		if (!trainingOnly && routine.maidDays.includes(iso)) lines.push('Maid comes');
		const start = lines.length;
		for (const item of items) {
			if (!item.days.includes(weekdayOf(iso))) continue;
			if (closedOnDate(item, iso)) { lines.push(`${item.title} closed`); continue; }
			if (offOnDate(item, iso)) continue;
			const selected = item.workouts && workoutForDate(item, iso);
			const workout = selected && progressWorkout(item, selected, log, targets);
			const courses = activeCourses(item, iso);
			const extra = workout ? ` · ${workout.muscleGroup}` : courses.length ? ` · ${courses.map((course) => (course.room ? `${course.name} (${course.room})` : course.name)).join(', ')}` : '';
			lines.push(`${routineTimeLabel(item)}  ${item.title}${extra}${item.optional || workout?.optional ? ' (optional)' : ''}`);
			if (item.note) lines.push(`    ${item.note}`);
			if (item.training && trainingDone(item, iso, log)) lines.push('    Done');
			for (const course of courses) for (const lesson of course.lessons) if (lesson.date === iso) lines.push(`    Activity: ${lesson.title}`);
			if (selected?.status === 'missing') lines.push('    No plan supplied for this week yet.');
			const done = selected?.status === 'dated' ? log[iso] : undefined;
			workout?.exercises.forEach((exercise, index) => {
				const target = joinParts([exercise.load, exercise.sets]);
				lines.push(`    ${index + 1}. ${exercise.name}${target ? ` — ${target}` : ''}`);
				const result = done?.exercises?.[exercise.name];
				if (result) lines.push(`       Done: ${resultText(result)}`);
			});
			if (done?.note) lines.push(`    Session note: ${done.note}`);
		}
		if (lines.length === start) lines.push(trainingOnly ? 'Rest day' : 'Nothing scheduled');
		lines.push('');
	}
	return lines.join('\r\n');
}

export interface FitnessSession {
	item: Activity; iso: Iso; name: string; done: number; note?: string;
	exercises: { exercise: ProgressExercise; result?: ExerciseEntry; done: boolean }[];
	status: 'logged' | 'closed' | 'upcoming' | 'today' | 'missed';
}
export function fitnessSessions(routine: Routine, monday: Iso, today: Iso, log: Log, targets: Targets): FitnessSession[] {
	const sessions: FitnessSession[] = [];
	for (const item of allActivities(routine)) {
		if (!item.workouts) continue;
		for (const iso of weekFrom(monday)) {
			if (!item.days.includes(weekdayOf(iso))) continue;
			const selected = workoutForDate(item, iso);
			const workout = selected.status === 'dated' && progressWorkout(item, selected, log, targets);
			if (!workout) continue;
			const exercises = workout.exercises.map((exercise) => {
				const result = log[iso]?.exercises?.[exercise.name];
				return { exercise, result, done: !!(result?.load || result?.reps) };
			});
			const done = exercises.filter((row) => row.done).length;
			const status = done ? 'logged' : closedOnDate(item, iso) ? 'closed' : iso > today ? 'upcoming' : iso === today ? 'today' : 'missed';
			sessions.push({ item, iso, name: workout.muscleGroup, exercises, done, status, note: log[iso]?.note });
		}
	}
	return sessions.sort((a, b) => a.iso.localeCompare(b.iso));
}
export function fitnessTotals(sessions: FitnessSession[]): { sessions: number; logged: number; exercises: number; done: number } {
	const open = sessions.filter((session) => session.status !== 'closed');
	return {
		sessions: open.length, logged: open.filter((session) => session.done).length,
		exercises: open.reduce((sum, session) => sum + session.exercises.length, 0), done: open.reduce((sum, session) => sum + session.done, 0)
	};
}
// What was logged in a week against its plan. Classes such as Muay Lao are listed as done or not marked.
export function buildFitnessReport(routine: Routine, monday: Iso, today: Iso, log: Log, targets: Targets): string {
	const sunday = shiftDay(monday, 6), week = weekFrom(monday);
	const sessions = fitnessSessions(routine, monday, today, log, targets), totals = fitnessTotals(sessions);
	const lines = [`FITNESS REPORT · WEEK ${weekNumber(monday)}`, `${formatClassDate(monday)} – ${formatClassDate(sunday)}`];
	if (monday > today) lines.push('This week has not started yet.');
	else if (today <= sunday) lines.push(`Week in progress, as of ${formatWeekTextDate(today)}.`);
	lines.push('');
	const block = (title: string, rows: string[]) => { if (rows.length) lines.push(title, ...rows, ''); };
	if (!sessions.length) lines.push('No gym plan for this week.', '');
	else {
		const finished = sessions.flatMap((session) => session.exercises).filter((row) => row.done);
		const rated = (effort: Effort | undefined) => finished.filter((row) => row.result?.effort === effort).length;
		const summary = [`Gym sessions logged: ${totals.logged} of ${totals.sessions}`, `Exercises logged: ${totals.done} of ${totals.exercises}`];
		if (totals.done) summary.push(`Ratings: ${rated('easy')} Easy, ${rated('moderate')} Moderate, ${finished.filter((row) => !effortLabel(row.result?.effort)).length} not rated`);
		const before = fitnessTotals(fitnessSessions(routine, shiftDay(monday, -7), today, log, targets));
		if (before.sessions) summary.push(`Week before: ${before.logged} of ${before.sessions} sessions, ${before.done} of ${before.exercises} exercises`);
		block('SUMMARY', summary);
		block('MISSED OR NOT LOGGED', sessions.flatMap((session) => {
			if (session.status === 'missed') return [`- ${formatWeekTextDate(session.iso)}: ${session.name} (whole session)`];
			const skipped = session.status === 'logged' && session.iso < today ? session.exercises.filter((row) => !row.done).map((row) => row.exercise.name) : [];
			return skipped.length ? [`- ${formatWeekTextDate(session.iso)}: ${skipped.join(', ')}`] : [];
		}));
		const changes: string[] = [], increases: string[] = [];
		for (const session of sessions) for (const { exercise, result, done } of session.exercises) {
			if (!done) continue;
			const name = `${exercise.name} (${dayTitle(dayNameOf(session.iso)).slice(0, 3)})`;
			const last = parseLoad(exercise.last?.load), used = parseLoad(result?.load);
			if (last && used) {
				if (!used.unit && !used.prefix) Object.assign(used, { prefix: last.prefix, unit: last.unit });
				if (used.unit === last.unit && used.prefix === last.prefix && used.value !== last.value) changes.push(`- ${name}: ${formatLoad(last)} to ${formatLoad(used)} (${stepText(last, used.value - last.value)})`);
			}
			const next = shiftDay(session.iso, 7), planned = workoutForDate(session.item, next).workout?.exercises.find((entry) => entry.name === exercise.name);
			const increase = planned && progressExercise(session.item, next, planned, log, {}).increase;
			if (increase) increases.push(`- ${name}: ${formatLoad(increase)}, try ${raiseLoad(increase, stepsFor(increase)[1])}`);
		}
		block('WEIGHT CHANGES', changes);
		block('TIME TO INCREASE NEXT WEEK', increases);
		lines.push('SESSIONS', '');
		const states = { closed: 'gym closed', upcoming: 'coming up', today: 'today, not logged yet', missed: 'not logged' };
		for (const session of sessions) {
			lines.push(`${formatWeekTextDate(session.iso).toUpperCase()} · ${session.name} · ${session.status === 'logged' ? `${session.done} of ${session.exercises.length} done` : states[session.status]}`);
			if (session.status === 'logged') session.exercises.forEach(({ exercise, result, done }, index) => {
				const target = joinParts([exercise.load, exercise.sets]);
				const actual = done && result ? joinParts([result.load, result.reps]) : '';
				lines.push(`  ${index + 1}. ${exercise.name}: ${done ? joinParts([actual, effortLabel(result?.effort)]) : 'not done'}${target && actual !== target ? ` (target ${target})` : ''}`);
				if (result?.note) lines.push(`     Note: ${result.note}`);
			});
			if (session.note) lines.push(`  Session note: ${session.note}`);
			lines.push('');
		}
	}
	// Today counts only once it is marked; last night's screens are marked the morning after.
	const marked = (key: 'food' | 'screens') => {
		const days = week.filter((iso) => iso < today || log[iso]?.daily?.[key]);
		return days.length ? `${days.filter((iso) => log[iso]?.daily?.[key]).length} of ${days.length} ${key === 'food' ? 'days' : 'nights'}` : 'nothing to count yet';
	};
	if (monday <= today) block('DAILY CHECK', [`Body weight: ${weightText(monday, sunday, log)}`, `Food on target: ${marked('food')}`, `Screens off on time: ${marked('screens')}`, ...alcoholText(routine.alcoholFreeSince, week, today, log)]);
	const classes = allActivities(routine).filter((item) => item.training)
		.flatMap((item) => week.filter((iso) => item.days.includes(weekdayOf(iso)) && !closedOnDate(item, iso)).map((iso) => ({ iso, title: item.title, done: trainingDone(item, iso, log) })))
		.sort((a, b) => a.iso.localeCompare(b.iso));
	block(`CLASSES: ${classes.filter((entry) => entry.done).length} of ${classes.length} done`, classes.map((entry) =>
		`- ${formatWeekTextDate(entry.iso)}: ${entry.title} · ${entry.done ? 'done' : entry.iso > today ? 'coming up' : entry.iso === today ? 'today, not marked yet' : 'missed or not marked'}`));
	return lines.join('\r\n').trimEnd();
}
// The week's finished days, and the streak as the week ended. Nothing when the counter is off or started later.
function alcoholText(since: Iso | undefined, week: Iso[], today: Iso, log: Log): string[] {
	const sunday = week[6];
	if (!since || since > sunday) return [];
	const drinks = drinkDays(log).filter((iso) => iso <= sunday), days = week.filter((iso) => iso >= since && iso < today);
	const { current } = alcoholFree(since, drinks, today > sunday ? shiftDay(sunday, 1) : today);
	const counted = days.length ? `${days.filter((iso) => !drinks.includes(iso)).length} of ${dayCount(days.length)}` : 'nothing to count yet';
	return [`Alcohol-free: ${counted} · streak ${dayCount(current)}`];
}
// The week's latest weight, against the last one from before the week.
function weightText(monday: Iso, sunday: Iso, log: Log): string {
	const weighed = Object.keys(log).filter((iso) => iso <= sunday && log[iso].daily?.weight).sort().map((iso) => ({ iso, weight: log[iso].daily?.weight ?? 0 }));
	const latest = weighed.filter((entry) => entry.iso >= monday).at(-1), earlier = weighed.filter((entry) => entry.iso < monday).at(-1);
	if (!latest) return 'not logged';
	if (!earlier) return `${latest.weight} kg`;
	const change = Math.round((latest.weight - earlier.weight) * 10) / 10;
	return `${latest.weight} kg${change ? ` (${change > 0 ? '+' : '−'}${Math.abs(change)} kg since ${formatClassDate(earlier.iso)})` : ` (same as ${formatClassDate(earlier.iso)})`}`;
}
