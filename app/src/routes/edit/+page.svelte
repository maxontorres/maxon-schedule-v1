<script lang="ts">
	import EditPage from '#lib/components/edit/EditPage.svelte';

	const screens = [
		['activities', 'Activities', 'Times, days, notes, icons and closed dates'],
		['classes', 'Classes', 'Terms, final exams, books and lessons'],
		['workouts', 'Workouts', 'Gym plans and exercises'],
		['dates', 'Holidays and maid days', 'Dates marked in the day bar'],
		['places', 'Places', 'Place names on the schedule']
	];
</script>

<EditPage title="Edit" back="/" backLabel="Back to schedule">
	<ul class="edit-list">
		{#each screens as [path, title, about] (path)}
			<li><a class="text-button edit-open" href="/edit/{path}">{title}<small>{about}</small></a></li>
		{/each}
	</ul>
</EditPage>
