// Test helper: version 1's public schedule.json as a Routine. Places and rosters are invented; the private files are never read.
import { readFileSync } from 'node:fs';
import type { Activity, Course, Routine, Workouts, WorkoutPlan } from '#lib/types.ts';
import { shiftDay, weekdays } from './dates.ts';

type Json = any;
export const v1File = (name: string) => readFileSync(new URL(`../../../fixtures/v1/${name}`, import.meta.url), 'utf8');
export function v1Json(): Json {
	return {
		...JSON.parse(v1File('schedule.json')),
		places: [{ id: 'gym', name: 'Test Gym' }, { id: 'office', name: 'Test Office' }, { id: 'college', name: 'Test College' }],
		students: {
			'Read This 2': ['Student One', 'Student Two'],
			'Daily Conversation (410)': {
				students: ['Student Three', 'Student Four'],
				activities: [{ title: 'Quiz', date: '2027-01-09', marks: { 'Student Three': '8/10' } }, { title: 'Homework' }]
			}
		}
	};
}

const dayIndexes = (days: string[]) => days.map((day) => weekdays.findIndex((name) => name === day));
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
function toWorkouts(workouts: Json): Workouts {
	return Object.fromEntries(Object.entries<Json>(workouts).map(([day, { name, ...workout }]) => [day, {
		...workout, muscleGroup: name ?? workout.muscleGroup,
		exercises: workout.exercises.map((exercise: Json) => (typeof exercise === 'string' ? { name: exercise } : exercise))
	}]));
}
export function toRoutine(json: Json): Routine {
	const toCourse = (course: Json, itemDays: string[], id: string): Course => {
		const roster = json.students?.[`${course.name} (${course.room})`] ?? json.students?.[course.name];
		const names: string[] = (Array.isArray(roster) ? roster : roster?.students) ?? [];
		return {
			...course, id, days: dayIndexes(course.days ?? itemDays),
			lessons: (course.lessons ?? []).map((lesson: Json, index: number) => ({ ...lesson, id: `${id}-lesson-${index}` })),
			students: names.map((name, index) => ({ id: `s${index}`, name })),
			assignments: (roster?.activities ?? []).map((entry: Json, index: number) => ({
				id: `a${index}`, title: entry.title, date: entry.date,
				marks: Object.fromEntries(Object.entries(entry.marks ?? {}).map(([name, mark]) => [`s${names.indexOf(name)}`, mark]))
			}))
		};
	};
	const toActivity = (item: Json, sectionTitle: string): Activity => {
		const days: string[] = item.days ?? weekdays, start = minutes(item.start), end = minutes(item.end);
		const plans: WorkoutPlan[] | undefined = item.workoutPlans?.map((plan: Json, index: number) => ({ ...plan, id: `plan-${index}`, workouts: toWorkouts(plan.workouts) }));
		plans?.sort((a, b) => a.startDate.localeCompare(b.startDate));
		plans?.forEach((plan, index) => { if (plans[index + 1]) plan.endDate ??= shiftDay(plans[index + 1].startDate, -1); });
		return {
			uuid: item.id, id: item.id, title: item.title, sectionTitle, start, end: end < start ? end + 1440 : end, days: dayIndexes(days),
			icon: item.icon, color: item.color, note: item.note, timeLabel: item.timeLabel,
			optional: !!item.optional, showEnd: !!item.showEnd, training: !!item.training, classDaysOnly: !!item.classDaysOnly, nowOnly: !!item.nowOnly,
			place: json.places?.find((place: Json) => place.id === item.place), closedDates: item.closedDates ?? [],
			workouts: item.workouts && toWorkouts(item.workouts), workoutPlans: plans,
			classes: item.classes?.map((course: Json, index: number) => toCourse(course, days, `${item.id}-class-${index}`))
		};
	};
	return {
		timezone: json.timezone, timezoneLabel: json.timezoneLabel, maidDays: json.maidDays ?? [], holidays: json.holidays ?? [],
		plates: json.plates ?? [], foodGroups: json.foodGroups ?? [], nutrition: json.nutrition ?? [],
		sections: json.sections.map((section: Json) => ({ uuid: section.id, id: section.id, title: section.title, items: section.items.map((item: Json) => toActivity(item, section.title)) }))
	};
}
