<script lang="ts" module>
	export interface DateRow { id: string; date: string; name: string }
</script>

<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { newId } from '#lib/data/actions.ts';
	import { clock } from '#lib/ui.svelte.ts';

	let { rows = $bindable(), legend, hint, nameLabel, addLabel }: {
		rows: DateRow[]; legend: string; hint?: string;
		/** Label of the text beside each date; leave out for plain dates. */
		nameLabel?: string;
		addLabel: string;
	} = $props();

	// Fixed when the form opens, so a row never jumps while its date is being typed.
	const pastIds = new Set(untrack(() => rows.filter((row) => row.date && row.date < clock.today).map((row) => row.id)));
	const past = $derived(rows.filter((row) => pastIds.has(row.id)));
	const current = $derived(rows.filter((row) => !pastIds.has(row.id)));
	let box: HTMLElement;

	async function add() {
		rows.push({ id: newId(), date: '', name: '' });
		await tick();
		box.querySelector<HTMLInputElement>('.edit-current .edit-date-row:last-child input')?.focus();
	}
	function drop(id: string) {
		rows = rows.filter((row) => row.id !== id);
		box.querySelector<HTMLButtonElement>('.edit-add')?.focus();
	}
</script>

{#snippet list(items: DateRow[])}
	{#each items as row (row.id)}
		<div class={['edit-date-row', nameLabel && 'is-named']}>
			<input class="student-input" type="date" aria-label="Date" bind:value={row.date} required={!!row.name.trim()} />
			{#if nameLabel}<input class="student-input" type="text" aria-label={nameLabel} placeholder={nameLabel} bind:value={row.name} required={!!row.date} />{/if}
			<button class="text-button" type="button" aria-label="Remove {row.name || row.date || 'empty row'}" onclick={() => drop(row.id)}>Remove</button>
		</div>
	{/each}
{/snippet}

<fieldset bind:this={box}>
	<legend>{legend}</legend>
	{#if hint}<p class="edit-hint">{hint}</p>{/if}
	{#if past.length}
		<details class="edit-past"><summary>Past dates ({past.length})</summary>{@render list(past)}</details>
	{/if}
	<div class="edit-current">{@render list(current)}</div>
	<button class="text-button edit-add" type="button" onclick={add}>{addLabel}</button>
</fieldset>
