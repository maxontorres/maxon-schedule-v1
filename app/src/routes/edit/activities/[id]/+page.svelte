<script lang="ts">
	import { page } from '$app/state';
	import ActivityForm from '#lib/components/edit/ActivityForm.svelte';
	import EditPage from '#lib/components/edit/EditPage.svelte';
	import { store } from '#lib/data/store.svelte.ts';

	const id = $derived(page.params.id);
	const row = $derived(store.tables.activities.find((activity) => activity.id === id));
</script>

{#key id}
	{#if id === 'new'}
		<ActivityForm sectionId={page.url.searchParams.get('section') ?? ''} />
	{:else if row}
		<ActivityForm {row} />
	{:else}
		<EditPage title="Activity not found" back="/edit/activities" backLabel="Activities"><p class="edit-hint">It may have been deleted.</p></EditPage>
	{/if}
{/key}
