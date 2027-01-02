import type { Iso, Log } from '#lib/types.ts';
import { shiftDay } from './dates.ts';

const daysBetween = (from: Iso, to: Iso) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
export const drinkDays = (log: Log): Iso[] => Object.keys(log).filter((iso) => log[iso].daily?.alcohol).sort();
export const dayCount = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

// Only finished days count, so today is added tomorrow. `since` is the first alcohol-free day; `drinks` is sorted.
export function alcoholFree(since: Iso, drinks: Iso[], today: Iso): { current: number; best: number; total: number } {
	let start = since, best = 0, total = 0, current = 0;
	for (const end of [...drinks.filter((iso) => iso >= since && iso <= today), null]) {
		current = Math.max(0, daysBetween(start, end ?? today));
		best = Math.max(best, current);
		total += current;
		if (end) start = shiftDay(end, 1);
	}
	return { current, best, total };
}

// The day before the current streak: the latest drink, or the day before counting began.
export const lastDrink = (since: Iso | undefined, log: Log): Iso | undefined => since && (drinkDays(log).filter((iso) => iso >= since).at(-1) ?? shiftDay(since, -1));
