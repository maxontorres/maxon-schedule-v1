<script lang="ts">
	import { store } from '#lib/data/store.svelte.ts';

	let { done }: { done: '' | 'Saved' | 'Deleted' } = $props();
</script>

<p class="students-save-status" role="status" hidden={!done}>
	{#if done}{done}{store.sync.state === 'synced' ? '.' : " on this device. It will sync when you're online."}{/if}
</p>
