<script lang="ts">
	import type { Snippet } from 'svelte';

	let { title, class: className = '', id, open = $bindable(false), onclose, children }: {
		title: string; class?: string; id?: string; open?: boolean; onclose?: () => void; children: Snippet;
	} = $props();

	const uid = $props.id();
	const titleId = $derived(id ? `${id.replace(/-dialog$/, '')}-title` : `${uid}-title`);
	let dialog: HTMLDialogElement;

	$effect(() => {
		if (open && !dialog.open) dialog.showModal();
		else if (!open && dialog.open) dialog.close();
	});
	function closed(event: Event) {
		if (event.target !== dialog) return;
		open = false;
		onclose?.();
	}
</script>

<dialog bind:this={dialog} {id} class={['exercise-dialog', className]} aria-labelledby={titleId} onclose={closed}>
	<header class="exercise-dialog-header"><h2 id={titleId}>{title}</h2><form method="dialog"><button class="workout-close" type="submit">Close</button></form></header>
	{@render children()}
</dialog>
