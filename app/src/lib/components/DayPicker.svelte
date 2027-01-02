<script lang="ts">
	import { formatDayHeading, formatFullDate, mondayOf, shiftDay, weekNumber } from '#lib/domain/dates.ts';
	import { holidayName } from '#lib/domain/schedule.ts';
	import type { Routine } from '#lib/types.ts';
	import { clock, view } from '#lib/ui.svelte.ts';

	let { routine }: { routine: Routine } = $props();
	let weekDays: HTMLElement;
	const iso = $derived(view.displayedDay), today = $derived(clock.today);
	const holiday = $derived(holidayName(routine, iso));
	const days = $derived(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, offset) => {
		const day = shiftDay(mondayOf(iso), offset);
		return { label, day, holiday: holidayName(routine, day), maid: routine.maidDays.includes(day) };
	}));

	function backToday() {
		view.choose(null);
		(weekDays.children[days.findIndex(({ day }) => day === view.displayedDay)] as HTMLElement | undefined)?.focus();
	}
	// Left and right change week, T goes back to today.
	function onkeydown(event: KeyboardEvent) {
		if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		if ((event.target as Element).closest?.('input, select, textarea, dialog, [contenteditable]')) return;
		if (event.key === 'ArrowLeft') view.choose(shiftDay(iso, -7));
		else if (event.key === 'ArrowRight') view.choose(shiftDay(iso, 7));
		else if (event.key.toLowerCase() === 't' && iso !== today) view.choose(null);
		else return;
		event.preventDefault();
	}
</script>

<svelte:document {onkeydown} />

<section id="day-picker" aria-labelledby="schedule-date">
	<div class="date-header">
		<div class="date-title"><h2 id="schedule-date" aria-live="polite">{formatDayHeading(iso, today)}</h2><p id="week-number" aria-live="polite">Week {weekNumber(iso)}</p></div>
		<button id="back-today" type="button" title="Back to today (T)" hidden={iso === today} onclick={backToday}>Back to today</button>
		<span class="week-arrows"><button type="button" id="previous-week" aria-label="Previous week" title="Previous week (←)" onclick={() => view.choose(shiftDay(iso, -7))}>‹</button><button type="button" id="next-week" aria-label="Next week" title="Next week (→)" onclick={() => view.choose(shiftDay(iso, 7))}>›</button></span>
	</div>
	<p id="holiday-day" class="maid-day" hidden={!holiday}>{holiday ? `Holiday: ${holiday}` : ''}</p>
	<p id="maid-day" class="maid-day" hidden={!routine.maidDays.includes(iso)}><span class="glyph glyph--maid" aria-hidden="true">{'🧹 '}</span>Maid comes</p>
	<div id="week-days" role="group" aria-label="Select schedule day" bind:this={weekDays}>
		{#each days as { label, day, holiday, maid }}
			<button type="button" value={day} class={{ 'is-today': day === today, 'is-holiday': !!holiday }} title={[holiday, maid && 'Maid comes'].filter(Boolean).join(' · ') || undefined}
				aria-label="{formatFullDate(day)}{day === today ? ', today' : ''}{holiday ? `, holiday: ${holiday}` : ''}{maid ? ', maid comes' : ''}"
				aria-pressed={day === iso} onclick={() => view.choose(day)}><span>{label}</span><strong>{Number(day.slice(-2))}</strong>{#if maid}<i class="glyph glyph--maid day-maid" aria-hidden="true">🧹</i>{/if}</button>
		{/each}
	</div>
</section>
