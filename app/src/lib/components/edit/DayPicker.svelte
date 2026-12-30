<script lang="ts">
	import { allDays, dayName } from './labels.ts';

	let { days = $bindable(), options = allDays, legend = 'Days' }: { days: number[]; options?: number[]; legend?: string } = $props();
	const shown = $derived(allDays.filter((day) => options.includes(day) || days.includes(day)));
</script>

<fieldset>
	<legend>{legend}</legend>
	<div class="edit-days">
		{#each shown as day (day)}
			<label class="edit-check"><input type="checkbox" value={day} bind:group={days} aria-label={dayName(day)} />{dayName(day).slice(0, 3)}</label>
		{/each}
	</div>
</fieldset>
