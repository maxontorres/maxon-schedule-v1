<script lang="ts">
	import EditPage from '#lib/components/edit/EditPage.svelte';
	import { daysText, whenText } from '#lib/components/edit/labels.ts';
	import { isTeaching } from '#lib/components/edit/ops.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { formatClassDate } from '#lib/domain/dates.ts';
	import type { ClassRow } from '#lib/types.ts';
	import { clock } from '#lib/ui.svelte.ts';

	const finished = (course: ClassRow) => !!course.final_exam_date && course.final_exam_date < clock.today;
	const blocks = $derived(store.tables.activities.filter((activity) => isTeaching(store.tables, activity)).map((activity) => ({
		...activity,
		classes: store.tables.classes.filter((course) => course.activity_id === activity.id)
			.sort((a, b) => Number(finished(a)) - Number(finished(b)) || b.start_date.localeCompare(a.start_date))
	})));
	const about = (course: ClassRow) => [
		course.room, daysText(course.days), `from ${formatClassDate(course.start_date)}`,
		finished(course) ? 'finished' : `final exam: ${course.final_exam_date ? formatClassDate(course.final_exam_date) : 'Pending'}`
	].filter(Boolean).join(' · ');
</script>

<EditPage title="Classes">
	{#each blocks as block (block.id)}
		<h2>{block.title} · {whenText(block)}</h2>
		<ul class="edit-list">
			{#each block.classes as course (course.id)}
				<li><a class="text-button edit-open" href="/edit/classes/{course.id}">{course.name}<small>{about(course)}</small></a></li>
			{/each}
		</ul>
		<div class="edit-buttons"><a class="text-button" href="/edit/classes/new?activity={block.id}">Add a class</a></div>
	{:else}
		<p class="edit-hint">No teaching activity yet. Add an activity with the Book icon first.</p>
	{/each}
</EditPage>
