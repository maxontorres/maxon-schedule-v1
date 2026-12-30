<script lang="ts">
	import { page } from '$app/state';
	import ClassForm from '#lib/components/edit/ClassForm.svelte';
	import EditPage from '#lib/components/edit/EditPage.svelte';
	import { store } from '#lib/data/store.svelte.ts';

	const id = $derived(page.params.id);
	const row = $derived(store.tables.classes.find((course) => course.id === id));
</script>

{#key id}
	{#if id === 'new'}
		<ClassForm activityId={page.url.searchParams.get('activity') ?? ''} />
	{:else if row}
		<ClassForm {row} />
	{:else}
		<EditPage title="Class not found" back="/edit/classes" backLabel="Classes"><p class="edit-hint">It may have been deleted.</p></EditPage>
	{/if}
{/key}
