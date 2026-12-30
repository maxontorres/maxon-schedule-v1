import type { Activity, Course, Iso, Routine } from '#lib/types.ts';
import { dayNameOf, formatClassDate, localDay, localMinute, shiftDay, weekdayOf } from './dates.ts';
import { workoutForDate } from './workouts.ts';

// An activity moved to its day: start and end count from today's midnight, and an optional weekday workout makes it optional.
export type ScheduleEvent = Activity & { source: Activity };
export interface ScheduleState {
	current: ScheduleEvent | null; also: ScheduleEvent | null; next: ScheduleEvent | null;
	until: number | undefined;
	minute: number;
}

export function allActivities(routine: Routine): Activity[] { return routine.sections.flatMap((section) => section.items); }

// closedDates are one-off closures, such as the gym over New Year.
export function closedOnDate(activity: Pick<Activity, 'closedDates'>, iso: Iso): boolean { return activity.closedDates.includes(iso); }
// Holidays only label a date; closedDates decide what is off.
export function holidayName(routine: Pick<Routine, 'holidays'> | null | undefined, iso: Iso): string {
	return routine?.holidays.find((holiday) => holiday.date === iso)?.name || '';
}

const isRunning = (course: Course, iso: Iso) => course.startDate <= iso && !(course.finalExamDate && course.finalExamDate < iso);
export function activeCourses(activity: Pick<Activity, 'classes'>, iso: Iso): Course[] {
	return (activity.classes || []).filter((course) => isRunning(course, iso) && course.days.includes(weekdayOf(iso)));
}
// The class cards for a date: running classes (also on an exam day outside their usual days), else the next to start.
export function visibleCourses(activity: Pick<Activity, 'classes'>, iso: Iso): Course[] {
	const classes = activity.classes || [], weekday = weekdayOf(iso);
	const active = classes.filter((course) => isRunning(course, iso) && (course.days.includes(weekday) || course.finalExamDate === iso));
	if (active.length) return active;
	const future = classes.filter((course) => course.startDate > iso && course.days.includes(weekday)).sort((a, b) => a.startDate.localeCompare(b.startDate));
	return future.filter((course) => course.startDate === future[0].startDate);
}
export function formatExamDate(course: Pick<Course, 'finalExamDate'>): string {
	return course.finalExamDate ? formatClassDate(course.finalExamDate) : 'Pending';
}

// classDaysOnly blocks (like weekend teaching) only exist on dates with a running class.
export function offOnDate(activity: Activity, iso: Iso): boolean {
	return closedOnDate(activity, iso) || (activity.classDaysOnly && !activeCourses(activity, iso).length);
}
// nowOnly activities appear in the Now card but never in the timeline.
export function shownOnDate(activity: Activity, iso: Iso): boolean {
	return !activity.nowOnly && activity.days.includes(weekdayOf(iso)) && !offOnDate(activity, iso);
}

export function getScheduleState(date: Date, activities: Activity[], timezone: string): ScheduleState {
	const today = localDay(date, timezone), minute = localMinute(date, timezone);
	const events: ScheduleEvent[] = [];
	// Include yesterday for sleep across midnight, and a week ahead for the next activity.
	for (let offset = -1; offset <= 7; offset++) {
		const iso = shiftDay(today, offset), weekday = weekdayOf(iso);
		for (const activity of activities) {
			if (!activity.days.includes(weekday) || offOnDate(activity, iso)) continue;
			events.push({
				...activity, source: activity,
				optional: activity.optional || !!activity.workouts?.[dayNameOf(iso)]?.optional,
				start: activity.start + offset * 1440, end: activity.end + offset * 1440
			});
		}
	}
	events.sort((a, b) => a.start - b.start);
	// Later starts take priority, so lunch interrupts office time. Optional
	// activities never interrupt a required one: they are shown as "also".
	const happening = events.filter((event) => event.start <= minute && event.end > minute);
	const required = happening.filter((event) => !event.optional);
	const current = (required.length ? required : happening).at(-1) ?? null;
	const also = happening.filter((event) => event.optional && event !== current).at(-1) ?? null;
	const next = events.find((event) => event.start > minute && !event.optional) ?? null;
	const until = current ? Math.min(current.end, next?.start ?? Infinity) : next?.start;
	return { current, also, next, until, minute };
}

export function formatScheduleTime(minute: number): string {
	const normalized = ((minute % 1440) + 1440) % 1440;
	const hour = Math.floor(normalized / 60);
	return `${hour % 12 || 12}:${String(normalized % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}
export function scheduleDayLabel(minute: number): string {
	const days = Math.floor(minute / 1440);
	return days > 1 ? `In ${days} days · ` : days === 1 ? 'Tomorrow · ' : '';
}
export function durationLabel(minutes: number): string {
	const hours = Math.floor(minutes / 60), rest = minutes % 60;
	if (!hours) return `${rest} min`;
	return rest ? `${hours} h ${rest} min` : `${hours} h`;
}
export function routineTimeLabel(activity: Pick<Activity, 'start' | 'end' | 'showEnd' | 'timeLabel'>): string {
	if (activity.timeLabel) return activity.timeLabel;
	const start = formatScheduleTime(activity.start), end = formatScheduleTime(activity.end);
	if (!activity.showEnd) return start;
	return start.slice(-2) === end.slice(-2) ? `${start.slice(0, -3)}–${end}` : `${start}–${end}`;
}
// The name on the Now card, with the day's class or optional workout.
export function activityLabel(entry: Activity | ScheduleEvent, iso: Iso): string {
	const activity = 'source' in entry ? entry.source : entry;
	const base = `${activity.title}${activity.optional ? ' (optional)' : ''}`;
	const workout = activity.workouts && workoutForDate(activity, iso).workout;
	if (workout?.optional) return `${base} · ${workout.muscleGroup || 'Workout'} (optional)`;
	const courses = activeCourses(activity, iso);
	return courses.length ? `${base} · ${courses.map((course) => course.name).join(', ')}` : base;
}
