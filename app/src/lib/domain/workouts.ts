import type { Activity, DayName, Effort, Exercise, ExerciseEntry, DayLog, Iso, Log, Targets, Workout, WorkoutPlan } from '#lib/types.ts';
import { dayNameOf, shiftDay } from './dates.ts';

export interface Load { prefix: string; value: number; unit: string }
export type ProgressExercise = Exercise & {
	moderates?: number;
	last?: { date: Iso; load: string; effort?: Effort } | null;
	increase?: Load | null; // the weight to raise, when it is time to increase
	picked?: string;
};
export type ProgressWorkout = Omit<Workout, 'exercises'> & { exercises: ProgressExercise[] };
export interface SelectedWorkout {
	day: DayName; date: Iso; plan?: WorkoutPlan; status: 'dated' | 'missing' | 'reference'; workout?: Workout;
}

export function planDates(plan: Pick<WorkoutPlan, 'startDate' | 'endDate'>): string {
	return plan.endDate ? `${plan.startDate} to ${plan.endDate}` : `from ${plan.startDate}`;
}
const covers = (plan: WorkoutPlan, iso: Iso) => plan.startDate <= iso && (!plan.endDate || iso <= plan.endDate);

export function workoutForDate(activity: Activity, iso: Iso): SelectedWorkout {
	const day = dayNameOf(iso);
	const plan = activity.workoutPlans?.find((plan) => covers(plan, iso));
	if (plan) return { day, date: iso, plan, status: 'dated', workout: plan.workouts[day] };
	const base = activity.workouts?.[day];
	if (activity.workoutPlans?.length && iso >= activity.workoutPlans[0].startDate)
		return { day, date: iso, status: 'missing', workout: base && { ...base, exercises: [] } };
	return { day, date: iso, status: 'reference', workout: base };
}
// The date's session, or the next one within a week.
export function selectWorkout(activity: Activity, iso: Iso): SelectedWorkout & { workout: Workout; today: boolean } {
	for (let offset = 0; offset < 7; offset++) {
		const date = shiftDay(iso, offset);
		const selected = workoutForDate(activity, date);
		if (selected.workout) return { ...selected, workout: selected.workout, today: offset === 0 };
	}
	return { day: dayNameOf(iso), date: iso, status: 'reference', workout: { muscleGroup: 'No gym session', exercises: [] }, today: true };
}

// Weight progression: a rating never changes the weight by itself. After an Easy, or two Moderates
// in a row, the next session says "Time to increase" and offers steps from the last weight used.
export const effortLabels: Record<Effort, string> = { easy: 'Easy', moderate: 'Moderate' };
export function parseLoad(text: string | null | undefined): Load | null {
	const match = /^(setting\s+)?(\d+(?:\.\d+)?)\s*(kg(?:\/(?:side|hand)| total)?)?$/i.exec((text || '').trim());
	return match && { prefix: match[1] ? 'Setting ' : '', value: Number(match[2]), unit: (match[3] || '').toLowerCase() };
}
export function formatLoad(load: Load): string {
	return `${load.prefix}${Math.round(load.value * 100) / 100}${load.unit && ` ${load.unit}`}`;
}
// The unit a typed weight gets. "15 kg/side + 9 kg" keeps its first unit; Bodyweight or no load at all starts in kg.
export function loadUnit(load: string | undefined): string {
	return parseLoad(load)?.unit ?? /^[\d.]+\s*(kg(?:\/(?:side|hand)| total)?)/i.exec(load ?? '')?.[1].toLowerCase() ?? 'kg';
}
// A typed number as a load like the one it replaces, or null when it is not a weight.
export function typedLoad(load: string | undefined, typed: string): string | null {
	const value = typed.trim().replace(',', '.');
	return /^\d+(\.\d+)?$/.test(value) && Number(value) > 0 ? formatLoad({ prefix: parseLoad(load)?.prefix ?? '', value: Number(value), unit: loadUnit(load) }) : null;
}
// Estimated weight of the empty bar, in kg.
const barWeights: Partial<Record<string, number>> = { 'EZ-Bar Biceps Curl': 10 };
// Both sides plus the bar, for a "kg/side" load on a bar with an estimate.
export function totalWeightText(name: string, text: string | undefined): string {
	const bar = barWeights[name];
	const load = parseLoad(text);
	if (!bar || load?.unit !== 'kg/side') return '';
	const total = formatLoad({ prefix: '', value: load.value * 2 + bar, unit: 'kg' });
	return `Total weight: about ${total} (2 × ${formatLoad({ ...load, unit: 'kg' })} + bar, estimated at ${bar} kg).`;
}
// Offered steps by unit, then the suggested one.
const loadSteps: Record<string, [number[], number]> = {
	'kg/hand': [[1, 2, 4], 2], 'kg/side': [[1.25, 2.5, 5], 2.5], 'kg total': [[2.5, 5, 10], 5], kg: [[1.25, 2.5, 5], 1.25]
};
export function stepsFor(load: Load): [steps: number[], best: number] { return loadSteps[load.unit] || [[1, 5, 10], 5]; }
export function raiseLoad(load: Load, step: number): string { return formatLoad({ ...load, value: load.value + step }); }
export function stepText(load: Load, step: number): string {
	return `${step < 0 ? '−' : '+'}${Math.round(Math.abs(step) * 100) / 100}${load.unit && ' kg'}`;
}

export function progressExercise(activity: Activity, iso: Iso, exercise: Exercise, log: Log, targets: Targets): Omit<ProgressExercise, 'name'> {
	const day = dayNameOf(iso), plans = activity.workoutPlans || [];
	let index = plans.findIndex((plan) => covers(plan, iso));
	if (index < 0) return { load: exercise.load, change: exercise.change };
	// A new target in a supplied plan starts over; an unchanged one carries on from the week before.
	while (index > 0) {
		const before = plans[index - 1].workouts[day]?.exercises.find((entry) => entry.name === exercise.name);
		if (plans[index - 1].endDate !== shiftDay(plans[index].startDate, -1) || !before || before.load !== exercise.load || before.sets !== exercise.sets) break;
		index--;
	}
	let load = parseLoad(exercise.load), moderates = 0, due = false;
	let last: ProgressExercise['last'] = null;
	const fixed = exercise.load && !load;
	for (const date of Object.keys(log).sort()) {
		if (date < plans[index].startDate || date >= iso || dayNameOf(date) !== day) continue;
		const done = log[date].exercises?.[exercise.name];
		if (!done || !(done.load || done.reps)) continue;
		// Bodyweight and the like stay as they are, unless a weight was added that day.
		if (fixed && !load && !parseLoad(done.load)) continue;
		// The weight actually used is the new starting point. A bare number keeps the target's unit.
		const used = parseLoad(done.load);
		if (used) {
			if (load && !used.unit && !used.prefix) Object.assign(used, { prefix: load.prefix, unit: load.unit });
			if (load && formatLoad(used) !== formatLoad(load)) moderates = 0;
			load = used;
		}
		moderates = done.effort === 'moderate' ? moderates + 1 : 0;
		due = done.effort === 'easy' || moderates >= 2;
		last = { date, load: load ? formatLoad(load) : '', effort: done.effort };
	}
	const picked = parseLoad(targets[iso]?.[exercise.name]);
	if (!load) return picked ? { load: formatLoad(picked), picked: formatLoad(picked), moderates, last } : { load: exercise.load, change: exercise.change, moderates, last };
	const result: Omit<ProgressExercise, 'name'> = {
		load: last ? formatLoad(load) : exercise.load, change: last ? undefined : exercise.change, moderates, last, increase: due ? load : null
	};
	if (picked) {
		result.load = result.picked = formatLoad(picked);
		if (picked.value !== load.value) result.change = stepText(load, picked.value - load.value);
	}
	return result;
}
export function progressWorkout(activity: Activity, selected: SelectedWorkout, log: Log, targets: Targets): ProgressWorkout | undefined {
	if (selected.status !== 'dated' || !selected.workout) return selected.workout;
	return {
		...selected.workout,
		exercises: selected.workout.exercises.map((exercise) => ({ ...exercise, ...progressExercise(activity, selected.date, exercise, log, targets) }))
	};
}
export function nextTargetText(activity: Activity, iso: Iso, name: string, done: ExerciseEntry, log: Log): string {
	const next = shiftDay(iso, 7);
	const exercise = workoutForDate(activity, next).workout?.exercises.find((entry) => entry.name === name);
	if (!exercise) return '';
	const { load, moderates, increase } = progressExercise(activity, next, exercise, log, {});
	if (!load) return 'Tap Edit weights to add what you used.';
	if (!parseLoad(load)) return 'Next time: same target.';
	if (increase) return `Next time: time to increase. Try ${raiseLoad(increase, stepsFor(increase)[1])}.`;
	if (done.effort === 'moderate' && moderates === 1) return `Next time: ${load}. One more Moderate and it's time to increase.`;
	return `Next time: ${load}`;
}

// A date can hold only a class or a daily check; a gym session needs exercises or a note.
export function hasGymLog(entry: DayLog | undefined): entry is DayLog {
	return !!entry && !!(entry.note || Object.keys(entry.exercises || {}).length);
}
export function trainingDone(activity: Pick<Activity, 'id'>, iso: Iso, log: Log): boolean { return !!log[iso]?.training?.[activity.id]; }
