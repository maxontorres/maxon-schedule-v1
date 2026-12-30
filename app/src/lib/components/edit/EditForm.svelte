<script lang="ts">
	import { tick, untrack, type Snippet } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import EditPage from './EditPage.svelte';
	import { flash } from './flash.ts';
	import SyncNote from './SyncNote.svelte';

	let { title, back, backLabel, draft, check, save, remove, children }: {
		title: string; back: string; backLabel?: string;
		/** Watched for unsaved edits. */
		draft: unknown;
		check: () => string[];
		save: () => void;
		/** Leave out where the form cannot be deleted. `loss` says what goes with it. */
		remove?: { what: string; loss: string; keeps?: string; run: () => void };
		children: Snippet;
	} = $props();

	let saved = $state.raw(untrack(() => JSON.stringify(draft)));
	const dirty = $derived(JSON.stringify(draft) !== saved);
	const stays = $derived(back === '/edit');
	let errors = $state.raw<string[]>([]);
	let done = $state<'' | 'Saved'>('');
	let blocked = $state.raw<(() => void) | null>(null);
	let confirming = $state(false);
	let leaving = false;
	let form: HTMLFormElement;
	let errorBox = $state<HTMLElement>();
	let keepEditing = $state<HTMLButtonElement>();
	let keepIt = $state<HTMLButtonElement>();

	$effect(() => { if (dirty) done = ''; });

	beforeNavigate((navigation) => {
		if (!dirty || leaving) return;
		navigation.cancel();
		// Closing the tab can only show the browser's own prompt.
		if (navigation.type === 'leave' || !navigation.to) return;
		const { url } = navigation.to, delta = navigation.type === 'popstate' ? navigation.delta : 0;
		blocked = () => (delta ? history.go(delta) : void goto(url));
		void tick().then(() => keepEditing?.focus());
	});
	function leave() {
		leaving = true;
		blocked?.();
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		blocked = null;
		errors = [];
		const invalid = form.querySelector<HTMLInputElement>(':is(input, select, textarea):invalid');
		if (invalid) {
			// A field inside a closed group cannot take focus.
			for (let group = invalid.closest('details'); group; group = group.parentElement?.closest('details') ?? null) group.open = true;
			invalid.reportValidity();
			return;
		}
		let problems = check();
		if (!problems.length) {
			try {
				save();
			} catch (error) {
				problems = [`Not saved. ${error instanceof Error ? error.message : 'Try again.'}`];
			}
		}
		if (problems.length) {
			errors = problems;
			await tick();
			errorBox?.focus();
			return;
		}
		saved = JSON.stringify(draft);
		if (stays) {
			await tick();
			done = 'Saved';
			return;
		}
		leaving = true;
		flash.done = 'Saved';
		await goto(back);
	}
	async function confirmRemove() {
		leaving = true;
		flash.done = 'Deleted';
		await goto(back);
		remove?.run();
	}
	async function askRemove() {
		confirming = true;
		await tick();
		keepIt?.focus();
	}
</script>

<EditPage {title} {back} {backLabel}>
	<form bind:this={form} class="edit-form" novalidate onsubmit={submit}>
		{@render children()}
		<div class="edit-actions">
			{#if errors.length}
				<div bind:this={errorBox} class="edit-alert" role="alert" tabindex="-1">
					{#each errors as error, index (index)}<p>{error}</p>{/each}
				</div>
			{/if}
			{#if blocked}
				<div class="edit-alert" role="alert">
					<p>You have unsaved changes.</p>
					<div class="edit-buttons">
						<button bind:this={keepEditing} class="text-button" type="button" onclick={() => (blocked = null)}>Keep editing</button>
						<button class="text-button" type="button" onclick={leave}>Leave without saving</button>
					</div>
				</div>
			{/if}
			<div class="edit-buttons">
				<button class="text-button edit-save" type="submit">Save</button>
				{#if dirty && !blocked}<span class="edit-hint">Not saved yet</span>{/if}
			</div>
			<SyncNote {done} />
		</div>
	</form>
	{#if remove}
		<div class="edit-delete">
			{#if confirming}
				<div class="edit-alert" role="group" aria-label="Confirm delete">
					<p><strong>Delete {remove.what}?</strong></p>
					{#if remove.loss}<p>This also deletes {remove.loss}.</p>{/if}
					{#if remove.keeps}<p>{remove.keeps}</p>{/if}
					<div class="edit-buttons">
						<button bind:this={keepIt} class="text-button" type="button" onclick={() => (confirming = false)}>Keep it</button>
						<button class="text-button" type="button" onclick={confirmRemove}>Delete</button>
					</div>
				</div>
			{:else}
				<button class="text-button" type="button" onclick={askRemove}>Delete {remove.what}</button>
			{/if}
		</div>
	{/if}
</EditPage>
