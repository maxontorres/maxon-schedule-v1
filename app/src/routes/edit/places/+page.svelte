<script lang="ts">
	import { tick, untrack } from 'svelte';
	import EditForm from '#lib/components/edit/EditForm.svelte';
	import { savePlaces } from '#lib/components/edit/ops.ts';
	import { newId } from '#lib/data/actions.ts';
	import { store } from '#lib/data/store.svelte.ts';

	const draft = $state(untrack(() => ({ places: store.tables.places.map(({ id, name }) => ({ id, name })) })));
	const uses = (id: string) => store.tables.activities.filter((activity) => activity.place_id === id).length;
	const removed = $derived(store.tables.places.filter((row) => uses(row.id) && !draft.places.some((place) => place.id === row.id)));
	let list: HTMLElement;

	async function add() {
		draft.places.push({ id: newId(), name: '' });
		await tick();
		list.querySelector<HTMLInputElement>('.edit-date-row:last-child input')?.focus();
	}
	const save = () => store.commit(savePlaces(store.tables, $state.snapshot(draft.places)));
</script>

<EditForm title="Places" back="/edit" {draft} check={() => []} {save}>
	<div class="places" bind:this={list}>
		{#each draft.places as place (place.id)}
			<div class="edit-date-row">
				<input class="student-input" type="text" aria-label="Place name" bind:value={place.name} required />
				<button class="text-button" type="button" aria-label="Remove {place.name || 'empty row'}" onclick={() => (draft.places = draft.places.filter((row) => row.id !== place.id))}>Remove</button>
			</div>
		{/each}
	</div>
	<button class="text-button" type="button" onclick={add}>Add a place</button>
	{#each removed as place (place.id)}
		<p class="edit-alert" role="status">Saving removes {place.name} from {uses(place.id)} {uses(place.id) === 1 ? 'activity' : 'activities'}.</p>
	{/each}
</EditForm>

<style>
	.places { margin-top: 16px; }
	p { margin-top: 12px; }
</style>
