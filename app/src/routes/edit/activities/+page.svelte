<script lang="ts">
	import { tick } from 'svelte';
	import EditPage from '#lib/components/edit/EditPage.svelte';
	import { whenText } from '#lib/components/edit/labels.ts';
	import { moveActivity, sectionActivities } from '#lib/components/edit/ops.ts';
	import { store } from '#lib/data/store.svelte.ts';

	const sections = $derived([...store.tables.sections].sort((a, b) => a.position - b.position)
		.map((section) => ({ ...section, items: sectionActivities(store.tables, section.id) })));

	async function move(id: string, by: -1 | 1, button: HTMLButtonElement) {
		store.commit(moveActivity(store.tables, id, by));
		await tick();
		// Moving the row drops focus. At either end of the list this button is off, so use the other one.
		(button.disabled ? button.parentElement?.querySelector<HTMLButtonElement>('button:not(:disabled)') : button)?.focus();
	}
</script>

<EditPage title="Activities">
	{#each sections as section (section.id)}
		<h2>{section.title}</h2>
		<ul class="edit-list">
			{#each section.items as activity, index (activity.id)}
				<li>
					<a class="text-button edit-open" href="/edit/activities/{activity.id}">{activity.title}<small>{whenText(activity)}</small></a>
					<button class="text-button" type="button" disabled={index === 0} aria-label="Move {activity.title} up" onclick={(event) => move(activity.id, -1, event.currentTarget)}>↑</button>
					<button class="text-button" type="button" disabled={index === section.items.length - 1} aria-label="Move {activity.title} down" onclick={(event) => move(activity.id, 1, event.currentTarget)}>↓</button>
				</li>
			{/each}
		</ul>
		<div class="edit-buttons"><a class="text-button" href="/edit/activities/new?section={section.id}">Add to {section.title}</a></div>
	{/each}
</EditPage>
