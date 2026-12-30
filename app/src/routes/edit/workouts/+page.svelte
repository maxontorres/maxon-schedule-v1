<script lang="ts">
	import EditPage from '#lib/components/edit/EditPage.svelte';
	import { isGym } from '#lib/components/edit/ops.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { formatClassDate } from '#lib/domain/dates.ts';
	import type { WorkoutPlanRow } from '#lib/types.ts';

	const gyms = $derived(store.tables.activities.filter((activity) => isGym(store.tables, activity)).map((activity) => ({
		...activity,
		// Newest first; the undated routine goes last.
		plans: store.tables.workout_plans.filter((plan) => plan.activity_id === activity.id).sort((a, b) => (b.start_date ?? '').localeCompare(a.start_date ?? ''))
	})));
	const dates = (plan: WorkoutPlanRow) => !plan.start_date ? 'Undated routine'
		: plan.end_date ? `${formatClassDate(plan.start_date)} to ${formatClassDate(plan.end_date)}`
		: `From ${formatClassDate(plan.start_date)} until the next plan`;
</script>

<EditPage title="Workouts">
	{#each gyms as gym (gym.id)}
		<h2>{gym.title}</h2>
		<ul class="edit-list">
			{#each gym.plans as plan (plan.id)}
				<li>
					<a class="text-button edit-open" href="/edit/workouts/{plan.id}">{plan.title}<small>{dates(plan)}</small></a>
					<a class="text-button copy" href="/edit/workouts/new?from={plan.id}" aria-label="Copy to a new plan: {plan.title}, {dates(plan)}">Copy to a new plan</a>
				</li>
			{/each}
		</ul>
		{#if !gym.plans.length}<div class="edit-buttons"><a class="text-button" href="/edit/workouts/new?activity={gym.id}">Add a plan</a></div>{/if}
	{:else}
		<p class="edit-hint">No gym activity yet. Add an activity with the Dumbbell icon first.</p>
	{/each}
</EditPage>

<style>
	.copy { flex: none; width: 104px; font-size: 13px; }
</style>
