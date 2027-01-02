<script module lang="ts">
	let linkFollowed = false;
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import AudioDialog from '#lib/components/AudioDialog.svelte';
	import DailyCheck from '#lib/components/DailyCheck.svelte';
	import DayPicker from '#lib/components/DayPicker.svelte';
	import FoodDialog from '#lib/components/FoodDialog.svelte';
	import NowCard from '#lib/components/NowCard.svelte';
	import Nutrition from '#lib/components/Nutrition.svelte';
	import StudentsDialog from '#lib/components/StudentsDialog.svelte';
	import Timeline from '#lib/components/Timeline.svelte';
	import { store } from '#lib/data/store.svelte.ts';
	import { alcoholFree, dayCount, drinkDays } from '#lib/domain/alcohol.ts';
	import { shiftDay, weekdayOf } from '#lib/domain/dates.ts';
	import { clock, openWeekText, view } from '#lib/ui.svelte.ts';

	const routine = $derived(store.routine?.sections.length ? store.routine : null);
	const since = $derived(store.routine?.alcoholFreeSince);
	const unavailable = $derived(!store.ready && (store.sync.state === 'error' || store.sync.state === 'offline'));
	let food: FoodDialog, students: StudentsDialog, audio: AudioDialog;

	// Honor a direct activity or section link once the rows exist, but only when the app opens.
	$effect(() => {
		if (!routine || linkFollowed) return;
		linkFollowed = true;
		const id = decodeURIComponent(location.hash.slice(1));
		const target = id && document.getElementById(id);
		if (!target) return;
		if (target.hidden) {
			const days = routine.sections.flatMap((section) => section.items.filter((item) => item.id === id || section.id === id)).flatMap((item) => item.days);
			const weekday = weekdayOf(view.displayedDay);
			const offset = [1, 2, 3, 4, 5, 6].find((offset) => days.includes((weekday + offset) % 7));
			if (offset) view.choose(shiftDay(view.displayedDay, offset));
		}
		tick().then(() => target.scrollIntoView());
	});
</script>

<!-- The dialogs stay outside the shell so its styles do not reach them. -->
<div id="agenda-page" class="shell">
	<header class="top"><div class="top-title"><h1><svg class="crest" viewBox="0 0 32 36" aria-hidden="true"><path d="M2 2h28v14c0 9-6 15-14 18C8 31 2 25 2 16z" fill="#c9a227" /><path d="M5 5h22v11c0 7-5 12-11 15C10 28 5 23 5 16z" fill="#1f3c8c" /><path d="M16 5v26" stroke="#2a4fae" stroke-width="5" /><path d="M15 8h2v17h-2z" fill="#e8ecf2" /><path d="M15 8h1v17h-1z" fill="#fff" /><path d="M10 23h12v2H10z" fill="#f2cf5b" /><path d="M15 25h2v4h-2z" fill="#7a4a1c" /><circle cx="16" cy="30" r="1.6" fill="#f2cf5b" /></svg><span class="page-name">Maxon Agenda</span></h1>{#if since}<p class="alcohol-count">{dayCount(alcoholFree(since, drinkDays(store.log), clock.today).current)} without alcohol</p>{/if}</div><span class="top-actions"><button id="open-settings" class="text-button" type="button" onclick={() => goto('/settings')}>Settings</button><button id="download-schedule" class="text-button" type="button" aria-haspopup="dialog" aria-controls="week-text-dialog" disabled={!routine} onclick={() => openWeekText({ iso: view.displayedDay })}>Week as text</button></span></header>
	<main>
		<div class="side">
			{#if routine}
				<NowCard {routine} />
				<Nutrition {routine} onswap={(group) => food.show(group)} />
			{/if}
		</div>
		<div class="day">
			{#if routine}
				<DayPicker {routine} />
				<DailyCheck />
				<Timeline {routine} onstudents={(course) => students.show(course)} onaudio={(course) => audio.show(course)} />
			{:else}
				<div class="timeline" aria-busy={!store.ready && !unavailable}>
					{#if store.ready}
						<p class="schedule-message" role="status">No schedule yet. Import version 1 in Settings.</p>
						<button class="text-button" type="button" onclick={() => goto('/settings')}>Open Settings</button>
					{:else}
						<p class="schedule-message" role="status">{unavailable ? 'Schedule unavailable. Please reload.' : 'Loading schedule…'}</p>
					{/if}
				</div>
			{/if}
		</div>
	</main>
</div>
<FoodDialog bind:this={food} />
<StudentsDialog bind:this={students} />
<AudioDialog bind:this={audio} />
