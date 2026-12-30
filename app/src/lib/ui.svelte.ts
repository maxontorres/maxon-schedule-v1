import { localDay, localMinute, mondayOf } from '#lib/domain/dates.ts';
import { store } from '#lib/data/store.svelte.ts';
import type { Iso } from '#lib/types.ts';

const timezone = () => store.routine?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
const minuteOf = (date: Date) => Math.floor(date.getTime() / 60000);

class Clock {
	now = $state.raw(new Date());
	readonly today: Iso = $derived(localDay(this.now, timezone()));
	readonly minute: number = $derived(localMinute(this.now, timezone()));
	tick() {
		const date = new Date();
		if (minuteOf(date) !== minuteOf(this.now)) this.now = date;
	}
}
export const clock = new Clock();

if (typeof document !== 'undefined') {
	setInterval(() => clock.tick(), 1000);
	document.addEventListener('visibilitychange', () => { if (!document.hidden) clock.tick(); });
}

class View {
	// null follows the clock, so the screen moves on at midnight.
	chosenDay = $state<Iso | null>(null);
	get displayedDay(): Iso { return this.chosenDay ?? clock.today; }
	choose(iso: Iso | null) { this.chosenDay = iso === clock.today ? null : iso; }
}
export const view = new View();

export const weekText = $state({ open: false, monday: '' as Iso, trainingOnly: false, report: false });

export function openWeekText({ iso, trainingOnly = false, report = false }: { iso: Iso; trainingOnly?: boolean; report?: boolean }) {
	const monday = mondayOf(iso), thisWeek = mondayOf(clock.today);
	// On a Sunday the workout page is already on next Monday; the report is about the week that is ending.
	weekText.monday = report && monday > thisWeek ? thisWeek : monday;
	weekText.trainingOnly = trainingOnly;
	weekText.report = report;
	weekText.open = true;
}
