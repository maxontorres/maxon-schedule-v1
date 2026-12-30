import { dayTitle, weekdays } from '#lib/domain/dates.ts';
import { formatScheduleTime } from '#lib/domain/schedule.ts';
import type { ActivityRow } from '#lib/types.ts';
import { byWeekday } from './ops.ts';

export const dayName = (day: number) => dayTitle(weekdays[day]);
export const allDays = [1, 2, 3, 4, 5, 6, 0];
export const daysText = (days: number[]) =>
	days.length === 7 ? 'Every day' : [...days].sort(byWeekday).map((day) => dayName(day).slice(0, 3)).join(', ');
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const timesText = (activity: Pick<ActivityRow, 'start_time' | 'end_time'>) =>
	`${formatScheduleTime(minutes(activity.start_time))} – ${formatScheduleTime(minutes(activity.end_time))}`;
export const whenText = (activity: ActivityRow) => `${daysText(activity.days)} · ${timesText(activity)}`;
