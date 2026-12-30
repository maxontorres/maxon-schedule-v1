<script lang="ts">
	import type { Snippet } from 'svelte';
	import { flash } from './flash.ts';
	import SyncNote from './SyncNote.svelte';

	let { title, back = '/edit', backLabel = 'Back to edit', children }: {
		title: string; back?: string; backLabel?: string; children: Snippet;
	} = $props();

	const done = flash.done;
	flash.done = '';
</script>

<header class="workout-page-header"><a class="workout-close" href={back}>← {backLabel}</a><span>Maxon Agenda / Edit</span></header>
<section class="workout-intro">
	<h1>{title}</h1>
	<SyncNote {done} />
	{@render children()}
</section>
