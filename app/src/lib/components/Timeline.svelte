<script module lang="ts">
	let showDone = $state(false);
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import ClassDetails from '#lib/components/ClassDetails.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PlaceTag from '#lib/components/PlaceTag.svelte';
	import { slide } from '#lib/components/slide.ts';
	import { toggleTraining } from '#lib/data/actions.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { dayTitle, shiftDay } from '#lib/domain/dates.ts';
	import { allActivities, getScheduleState, routineTimeLabel, shownOnDate } from '#lib/domain/schedule.ts';
	import { selectWorkout, trainingDone } from '#lib/domain/workouts.ts';
	import type { Activity, Course, Routine } from '#lib/types.ts';
	import { clock, view } from '#lib/ui.svelte.ts';

	let { routine, onstudents, onaudio }: { routine: Routine; onstudents: (course: Course) => void; onaudio: (course: Course) => void } = $props();
	const iso = $derived(view.displayedDay), today = $derived(clock.today);
	const currentId = $derived(iso === today ? getScheduleState(clock.now, allActivities(routine), routine.timezone).current?.id : undefined);
	const isPast = (activity: Activity) => iso === today && activity.id !== currentId && activity.end <= clock.minute && activity.end < 1440
		&& !(activity.training && !trainingDone(activity, today, store.log));
	const phases = $derived(routine.sections.map((section) => {
		const rows = section.items.map((activity) => ({ activity, shown: shownOnDate(activity, iso), past: isPast(activity) }));
		return { section, rows, shown: rows.some((row) => row.shown), remaining: rows.some((row) => row.shown && !row.past) };
	}));
	const done = $derived(phases.reduce((sum, phase) => sum + phase.rows.filter((row) => row.shown && row.past).length, 0));
	$effect(() => { if (!done) showDone = false; });

	// Finished rows, and sections where every row is finished, slide open or closed.
	let timeline: HTMLElement, animating = false, closing = $state(false);
	function doneTargets() {
		return phases.filter((phase) => phase.shown).flatMap((phase) => phase.remaining
			? phase.rows.filter((row) => row.shown && row.past).map((row) => row.activity.id) : [phase.section.id])
			.map((id) => timeline.querySelector<HTMLElement>(`#${CSS.escape(id)}`)!);
	}
	async function toggleDone() {
		if (animating) return;
		animating = true;
		if (!showDone) {
			showDone = true;
			await tick();
			await slide(doneTargets(), true);
		} else {
			closing = true;
			await slide(doneTargets(), false);
			showDone = false;
			closing = false;
		}
		animating = false;
	}

	let failedTraining = $state('');
	function markTraining(activity: Activity) {
		failedTraining = '';
		try { toggleTraining(activity, iso); } catch { failedTraining = `${activity.id} ${iso}`; }
	}

	// Swipe left or right to change day.
	let swipe: { x: number; y: number } | null = null;
	function ontouchstart(event: TouchEvent) {
		const touch = event.touches[0];
		swipe = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
	}
	function ontouchend(event: TouchEvent) {
		if (!swipe) return;
		const touch = event.changedTouches[0];
		const dx = touch.clientX - swipe.x, dy = touch.clientY - swipe.y;
		swipe = null;
		if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) view.choose(shiftDay(iso, dx < 0 ? 1 : -1));
	}
</script>

<button id="toggle-done" class="done-toggle" type="button" aria-expanded={showDone && !closing} hidden={!done} onclick={toggleDone}>{showDone ? 'Hide done' : `Show ${done} done`}</button>
<!-- svelte-ignore a11y_no_static_element_interactions (swiping is an extra; the buttons do the same) -->
<div class={['timeline', showDone && 'show-done']} aria-busy="false" bind:this={timeline} {ontouchstart} {ontouchend}>
	{#each phases as { section, rows, shown, remaining } (section.uuid)}
		<section class={['phase', !showDone && !remaining && 'all-done']} id={section.id} tabindex="-1" hidden={!shown}>
			<h2>{section.title}</h2>
			{#each rows as { activity, shown, past } (activity.uuid)}
				{const current = $derived(activity.id === currentId)}
				{const selected = $derived(activity.workouts && (Object.keys(activity.workouts).length || activity.workoutPlans?.length) ? selectWorkout(activity, iso) : undefined)}
				<div class={['item', current && 'is-current', past && 'is-past']} id={activity.id} tabindex="-1" hidden={!shown} aria-current={current ? 'true' : undefined}>
					<time>{#each routineTimeLabel(activity).split(/(AM|PM)/) as piece}{#if piece === 'AM' || piece === 'PM'}<span class="time-period">{piece}</span>{:else}{piece}{/if}{/each}</time>
					<Icon {activity} icon={selected?.workout?.icon} />
					<b>{activity.title}{#if activity.optional}<span class="optional-label">{' (optional)'}</span>{/if}</b>
					{#if activity.note || activity.place || selected || activity.training || activity.classes}
						<div class="item-details">
							{#if activity.note}<span class="note">{activity.note}</span>{/if}
							{#if activity.place}<PlaceTag name={activity.place.name} />{/if}
							{#if selected}
								<span class={['workout-summary', selected.workout?.optional && 'optional-label']}>{selected.today ? '' : 'Next: '}{dayTitle(selected.day)} · {selected.workout?.muscleGroup || 'Workout not set'}{selected.workout?.optional ? ' (optional)' : ''}</span>
								<button class="workout-overview" type="button" onclick={() => goto(`/workout/${selected.date}`)}>View workout</button>
							{/if}
							{#if activity.training}
								{const marked = $derived(trainingDone(activity, iso, store.log))}
								<button class="text-button training-done" type="button" disabled={iso > today && !marked} aria-pressed={marked} aria-label="{activity.title}: done" onclick={() => markTraining(activity)}>{marked ? '✓ Done' : 'Mark done'}</button>
								<span class="effort-error" role="alert">{failedTraining === `${activity.id} ${iso}` ? 'Could not save. Please try again.' : ''}</span>
							{/if}
							{#if activity.classes}<ClassDetails {activity} {onstudents} {onaudio} />{/if}
						</div>
					{/if}
				</div>
			{/each}
		</section>
	{/each}
</div>
