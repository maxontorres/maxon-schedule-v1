<script lang="ts">
	import type { Snippet } from 'svelte';
	import EditPage from '#lib/components/edit/EditPage.svelte';
	import { store } from '#lib/data/store.svelte.ts';

	let { children }: { children: Snippet } = $props();
</script>

<main class="workout-page edit-page">
	{#if !store.ready}
		<p class="edit-loading" role="status">Loading…</p>
	{:else if store.empty}
		<EditPage title="Edit" back="/" backLabel="Back to schedule">
			<p class="edit-hint">Nothing to edit yet. Bring in your schedule from Settings first.</p>
			<div class="edit-buttons"><a class="text-button" href="/settings">Settings</a></div>
		</EditPage>
	{:else}
		{@render children()}
	{/if}
</main>

<style>
	.edit-page { max-width: 760px; }
	.edit-loading { margin-top: 16px; padding: 16px; background: var(--face); box-shadow: var(--raised); }
	/* Shared by every edit screen, so the screens hold no copies. */
	.edit-page :global {
		.workout-page-header { z-index: 7; }
		.workout-page-header a.workout-close, a.text-button { display: inline-flex; align-items: center; text-decoration: none; }
		.workout-intro { padding: 20px 16px 16px; }
		h1 { font-size: clamp(24px, 4vw, 32px); }
		h2 { margin: 24px 0 8px; font-size: 16px; }
		label { display: block; margin: 16px 0 0; font-size: 14px; font-weight: 700; }
		label > :is(input:not([type='checkbox'], [type='radio']), select, textarea) { display: block; margin-top: 4px; font-weight: 400; }
		.student-input { min-width: 0; font-size: 16px; }
		textarea.student-input { resize: vertical; line-height: 1.4; }
		select.student-input { text-overflow: ellipsis; }
		fieldset { min-width: 0; margin: 16px 0 0; padding: 0; border: 0; }
		legend { padding: 0; margin-bottom: 4px; font-size: 14px; font-weight: 700; }
		summary { list-style-position: inside; }
		label.edit-check { display: flex; align-items: center; gap: 8px; min-height: 44px; margin: 0; font-size: 15px; font-weight: 400; cursor: pointer; }
		.edit-check input { flex: none; width: 20px; height: 20px; margin: 0; accent-color: var(--select); }
		.edit-days { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); column-gap: 8px; }
		.edit-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 12px; align-items: end; }
		.edit-hint { margin-top: 8px; font-size: 14px; color: var(--muted); }
		.edit-buttons { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
		.edit-buttons .edit-hint { margin: 0; }
		.edit-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; margin: 12px 0 0; padding: 0; list-style: none; }
		.edit-list li { display: flex; gap: 6px; }
		.edit-list a.edit-open { flex: 1; min-width: 0; flex-direction: column; align-items: flex-start; justify-content: center; padding: 8px 12px; font-size: 16px; font-weight: 700; overflow-wrap: anywhere; }
		.edit-open small { font-size: 13px; font-weight: 400; color: var(--muted); }
		.edit-list button { flex: none; }
		.edit-date-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; margin-bottom: 8px; }
		.edit-date-row.is-named { padding-bottom: 8px; border-bottom: 1px dotted var(--line); }
		.edit-date-row.is-named input[type='text'] { grid-row: 2; grid-column: 1 / -1; }
		.edit-past > summary { min-height: 44px; padding: 10px 0; font-size: 14px; cursor: pointer; }
		.edit-alert { margin-bottom: 8px; padding: 10px 12px; font-size: 15px; background: var(--field); color: var(--ink); box-shadow: var(--sunken); overflow-wrap: anywhere; }
		.edit-alert p + p { margin-top: 6px; }
		.edit-actions { position: sticky; bottom: 0; z-index: 5; margin: 20px 0 0; padding: 8px 0 calc(8px + env(safe-area-inset-bottom)); background: var(--face); border-top: 1px solid var(--line); }
		.edit-actions > .edit-buttons { margin-top: 0; }
		.edit-actions .students-save-status { margin: 8px 0 0; }
		.edit-save { min-width: 120px; font-weight: 700; }
		.edit-delete { margin-top: 24px; }
		@media (min-width: 600px) {
			.edit-date-row.is-named { grid-template-columns: 170px minmax(0, 1fr) auto; }
			.edit-date-row.is-named input[type='text'] { grid-row: 1; grid-column: 2; }
		}
	}
</style>
