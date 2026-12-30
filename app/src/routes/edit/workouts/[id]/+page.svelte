<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import EditPage from '#lib/components/edit/EditPage.svelte';
	import { copyPlan, isGym, planDraft, type PlanDraft } from '#lib/components/edit/ops.ts';
	import PlanForm from '#lib/components/edit/PlanForm.svelte';
	import { newId } from '#lib/data/actions.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { mondayOf, shiftDay } from '#lib/domain/dates.ts';
	import { clock } from '#lib/ui.svelte.ts';

	const id = $derived(page.params.id ?? '');
	const from = $derived(page.url.searchParams.get('from'));

	// The Monday after today and after every plan so far.
	function nextMonday(activityId: string) {
		const plans = store.tables.workout_plans.filter((plan) => plan.activity_id === activityId);
		const last = [clock.today, ...plans.flatMap((plan) => [plan.start_date ?? '', plan.end_date ?? ''])].sort().at(-1)!;
		return shiftDay(mondayOf(last), 7);
	}
	function load(): PlanDraft | null {
		if (id !== 'new') return planDraft(store.tables, id);
		if (from) {
			const source = store.tables.workout_plans.find((plan) => plan.id === from);
			return source ? copyPlan(store.tables, from, nextMonday(source.activity_id), newId) : null;
		}
		const activityId = page.url.searchParams.get('activity');
		const gym = store.tables.activities.find((activity) => (activityId ? activity.id === activityId : isGym(store.tables, activity)));
		return gym ? { id: newId(), activity_id: gym.id, title: '', dated: true, start_date: nextMonday(gym.id), end_date: '', notes: '', workouts: [] } : null;
	}
	// Loaded once per address: a later sync must not reset a draft.
	const plan = $derived.by(() => {
		void [id, from];
		return untrack(load);
	});
	const activity = $derived(store.tables.activities.find((row) => row.id === plan?.activity_id));
</script>

{#key plan}
	{#if plan && activity}
		<PlanForm {plan} {activity} isNew={id === 'new'} copiedFrom={id === 'new' && from ? plan.title : ''} />
	{:else}
		<EditPage title="Plan not found" back="/edit/workouts" backLabel="Workouts"><p class="edit-hint">It may have been deleted.</p></EditPage>
	{/if}
{/key}
