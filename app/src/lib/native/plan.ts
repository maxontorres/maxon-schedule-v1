// Works out which notifications to schedule. Pure: no plugin, no store.
import type { Activity, Iso, Routine } from '#lib/types.ts';
import { dayNameOf, localDay, localMinute, shiftDay } from '#lib/domain/dates.ts';
import { activeCourses, allActivities, formatScheduleTime, shownOnDate } from '#lib/domain/schedule.ts';
import { workoutForDate } from '#lib/domain/workouts.ts';

export interface NotificationSettings { on: boolean; muted: string[] } // muted holds activity uuids, so new activities start on
export interface PlannedNotification { id: number; title: string; body: string; at: Date }

export const maxPlanned = 200; // Android allows an app 500 alarms

// The moment a clock in `timezone` shows this day and minute, whatever zone the phone is in.
export function zonedDate(iso: Iso, minute: number, timezone: string): Date {
	const wall = Date.parse(`${iso}T00:00:00Z`) + minute * 60000;
	let time = wall;
	// The second pass corrects days when the clocks change.
	for (let pass = 0; pass < 2; pass++) {
		const guess = new Date(time);
		const shown = Date.parse(`${localDay(guess, timezone)}T00:00:00Z`) + localMinute(guess, timezone) * 60000;
		time += wall - shown;
	}
	return new Date(time);
}

// Activities that can ever notify, for the settings list.
export function notifiable(routine: Routine): Activity[] {
	return allActivities(routine).filter((activity) => !activity.nowOnly && !activity.optional);
}

export function planNotifications(routine: Routine, from: Date, days: number, settings: NotificationSettings): PlannedNotification[] {
	if (!settings.on) return [];
	const today = localDay(from, routine.timezone), last = from.getTime() + days * 86400000;
	const activities = notifiable(routine).filter((activity) => !settings.muted.includes(activity.uuid));
	const planned: Omit<PlannedNotification, 'id'>[] = [];
	for (let offset = 0; offset <= days; offset++) {
		const iso = shiftDay(today, offset);
		for (const activity of activities) {
			if (!shownOnDate(activity, iso)) continue;
			const workout = activity.workouts && workoutForDate(activity, iso).workout;
			if ((workout ?? activity.workouts?.[dayNameOf(iso)])?.optional) continue;
			const at = zonedDate(iso, activity.start, routine.timezone);
			if (at <= from || at.getTime() > last) continue;
			const detail = workout?.muscleGroup || activeCourses(activity, iso).map((course) => course.name).join(', ');
			planned.push({
				title: activity.title,
				body: [`Until ${formatScheduleTime(activity.end)}`, activity.place?.name, detail].filter(Boolean).join(' · '),
				at
			});
		}
	}
	planned.sort((a, b) => a.at.getTime() - b.at.getTime());
	// Ids must fit a 32-bit integer: the minute since 1970, with room for 32 starts in the same minute.
	let minute = 0, index = 0;
	return planned.slice(0, maxPlanned).map((entry) => {
		const current = Math.floor(entry.at.getTime() / 60000);
		index = current === minute ? index + 1 : 0;
		minute = current;
		return { id: current * 32 + index, ...entry };
	});
}
