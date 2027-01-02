<script lang="ts">
	import { setLastDrink } from '#lib/data/actions.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { lastDrink } from '#lib/domain/alcohol.ts';
	import { clock } from '#lib/ui.svelte.ts';

	let day = $derived(lastDrink(store.routine?.alcoholFreeSince, store.log) ?? '');
	let status = $state('');

	function save(event: SubmitEvent) {
		event.preventDefault();
		if (day > clock.today) { status = 'Choose today or an earlier date.'; return; }
		const off = !day;
		try { setLastDrink(day || null); } catch { status = 'Could not save. Please try again.'; return; }
		status = off ? 'Counter off.' : 'Saved.';
	}
</script>

<section class="panel" id="alcohol" aria-labelledby="alcohol-title">
	<h2 id="alcohol-title">Last drink</h2>
	<form onsubmit={save}>
		<input id="last-drink" class="student-input" type="date" aria-labelledby="alcohol-title" max={clock.today} bind:value={day} />
		<button class="text-button" type="submit">Save</button>
	</form>
	<div role="status">{#if status}<p>{status}</p>{/if}</div>
</section>

<style>
	form { display: flex; flex-wrap: wrap; gap: 8px; }
	input { min-width: 0; min-height: 44px; font-size: 16px; }
</style>
