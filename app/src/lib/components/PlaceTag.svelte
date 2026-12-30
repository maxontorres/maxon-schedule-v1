<script lang="ts">
	import Glyph from '#lib/components/Glyph.svelte';
	let { name }: { name: string } = $props();
</script>

<span class="place"><Glyph kind="place" emoji="📍" label={name} /></span>
