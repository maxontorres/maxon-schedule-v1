import type { Iso } from '#lib/types.ts';
import { isIso, weekdays } from './dates.ts';

// Checks for the edit forms, from version 1's normalizeRoutine. Each returns the messages to show; none means valid.
// Empty dates can be '', null or undefined, as they come from date inputs or rows.
export interface PlanRange { id: string; startDate: Iso; endDate?: Iso | null }
export interface ActivityDraft { title: string; start: string; end: string; days: number[]; icon: string; color: string } // times are HH:MM
export interface CourseDraft {
	name: string; room?: string | null; days: number[]; startDate: string; finalExamDate?: string | null; lessons?: { date: string; title: string }[];
}
export interface PlanDraft extends PlanRange {
	title: string; workoutDays?: number[]; activityDays?: number[]; // weekdays with a session, and the gym's own days
	exercises?: { name: string }[];
}

const badDays = (days: number[]) => !days.length || days.some((day) => !weekdays[day]);
const isTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d(:00)?$/.test(value);

// A plan without an end date runs until the next plan starts, so it only clashes with one starting the same day.
export function planOverlap(plans: PlanRange[]): string | null {
	const sorted = [...plans].sort((a, b) => a.startDate.localeCompare(b.startDate));
	const clash = sorted.some((plan, index) => index > 0 && plan.startDate <= (sorted[index - 1].endDate || sorted[index - 1].startDate));
	return clash ? 'Workout plan dates must not overlap.' : null;
}
export function activityErrors(draft: ActivityDraft): string[] {
	const errors: string[] = [];
	if (!draft.title.trim()) errors.push('Activities need a title.');
	if (!isTime(draft.start) || !isTime(draft.end)) errors.push('Use HH:MM times for the start and end.');
	else if (draft.start.slice(0, 5) === draft.end.slice(0, 5)) errors.push('The start and end times must be different.');
	if (badDays(draft.days)) errors.push('Choose at least one day.');
	if (!/^[a-z-]+$/.test(draft.icon)) errors.push('Choose an icon.');
	if (!['amber', 'mint', 'blue', 'lavender'].includes(draft.color)) errors.push('Choose a color.');
	return errors;
}
export function courseErrors(draft: CourseDraft, activityDays: number[]): string[] {
	const errors: string[] = [];
	if (!draft.name.trim()) errors.push('Classes need a name.');
	if (!isIso(draft.startDate)) errors.push('Choose a valid start date.');
	if (draft.finalExamDate && !isIso(draft.finalExamDate)) errors.push('Choose a valid final exam date.');
	else if (draft.finalExamDate && isIso(draft.startDate) && draft.finalExamDate < draft.startDate) errors.push('The final exam must be on or after the class start date.');
	if (badDays(draft.days)) errors.push('Choose at least one day.');
	else if (draft.days.some((day) => !activityDays.includes(day))) errors.push('Class days must match the teaching block.');
	if (draft.lessons?.some((lesson) => !lesson.title.trim() || !isIso(lesson.date))) errors.push('Class lessons need a title and date.');
	return errors;
}
export function planErrors(draft: PlanDraft, otherPlans: PlanRange[]): string[] {
	const errors: string[] = [];
	if (!draft.title.trim()) errors.push('Dated plans need a title.');
	const startValid = isIso(draft.startDate), endValid = !draft.endDate || isIso(draft.endDate);
	if (!startValid) errors.push('Choose a valid start date.');
	if (!endValid) errors.push('Choose a valid end date.');
	if (startValid && endValid) {
		if (draft.endDate && draft.endDate < draft.startDate) errors.push('A workout plan must end on or after its start date.');
		else {
			const overlap = planOverlap([...otherPlans.filter((plan) => plan.id !== draft.id), draft]);
			if (overlap) errors.push(overlap);
		}
	}
	if (draft.activityDays && draft.workoutDays?.some((day) => !draft.activityDays?.includes(day))) errors.push('Dated gym sessions must match gym training days.');
	if (draft.exercises?.some((exercise) => !exercise.name.trim())) errors.push('Exercises need a name.');
	return errors;
}
