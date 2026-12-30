import type { DayName, Iso } from '#lib/types.ts';

export const weekdays: DayName[] = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const utc = (iso: Iso) => new Date(`${iso}T00:00:00Z`);

export function shiftDay(iso: Iso, offset: number): Iso {
	const date = utc(iso);
	date.setUTCDate(date.getUTCDate() + offset);
	return date.toISOString().slice(0, 10);
}
export function weekdayOf(iso: Iso): number { return utc(iso).getUTCDay(); }
export function dayNameOf(iso: Iso): DayName { return weekdays[weekdayOf(iso)]; }
export function mondayOf(iso: Iso): Iso { return shiftDay(iso, -((weekdayOf(iso) + 6) % 7)); }
// ISO week number: weeks start on Monday, and week 1 holds the year's first Thursday.
export function weekNumber(iso: Iso): number {
	const thursday = shiftDay(mondayOf(iso), 3);
	return Math.floor((utc(thursday).getTime() - utc(`${thursday.slice(0, 4)}-01-01`).getTime()) / 604800000) + 1;
}

// Building an Intl formatter is slow, so keep one per time zone.
const localFormatters = new Map<string, Intl.DateTimeFormat>();
const clockFormatters = new Map<string, Intl.DateTimeFormat>();
function cached(map: Map<string, Intl.DateTimeFormat>, locale: string, options: Intl.DateTimeFormatOptions & { timeZone: string }) {
	let formatter = map.get(options.timeZone);
	if (!formatter) map.set(options.timeZone, (formatter = new Intl.DateTimeFormat(locale, options)));
	return formatter;
}
function localParts(date: Date, timeZone: string): Record<string, string> {
	const formatter = cached(localFormatters, 'en-CA', {
		timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
	});
	return Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
}
export function localDay(date: Date, timezone: string): Iso {
	const parts = localParts(date, timezone);
	return `${parts.year}-${parts.month}-${parts.day}`;
}
export function localMinute(date: Date, timezone: string): number {
	const parts = localParts(date, timezone);
	return Number(parts.hour) * 60 + Number(parts.minute);
}
export function formatClock(date: Date, timezone: string): string {
	return cached(clockFormatters, 'en-US', { timeZone: timezone, hour: 'numeric', minute: '2-digit' }).format(date);
}

export function isIso(value: unknown): value is Iso {
	if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const date = utc(value);
	return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const classDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
const weekTextDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric' });
const fullDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'full' });
const headingDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
const shortMonthDay = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });

export function formatClassDate(iso: Iso): string { return classDate.format(utc(iso)); }
export function formatWeekTextDate(iso: Iso): string { return weekTextDate.format(utc(iso)); }
export function formatFullDate(iso: Iso): string { return fullDate.format(utc(iso)); }
export function formatShortMonthDay(iso: Iso): string { return shortMonthDay.format(utc(iso)); }
// The year shows only when browsing outside the current one.
export function formatDayHeading(iso: Iso, today: Iso): string {
	return (iso.slice(0, 4) === today.slice(0, 4) ? headingDate : fullDate).format(utc(iso));
}
export function dayTitle(day: string): string { return day[0].toUpperCase() + day.slice(1); }
