<script lang="ts">
	import { setDaily } from '#lib/data/actions.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { shiftDay } from '#lib/domain/dates.ts';
	import { clock, view } from '#lib/ui.svelte.ts';

	const iso = $derived(view.displayedDay), night = $derived(shiftDay(iso, -1));
	const screens = $derived(!!store.log[night]?.daily?.screens);
	// Starts over when the shown day changes.
	let status = $derived.by(() => { void iso; return ''; });

	function save(day: string, patch: Parameters<typeof setDaily>[1]) {
		try { setDaily(day, patch); } catch { status = 'Could not save. Please try again.'; return; }
		status = '';
	}
</script>

<section id="daily-check" class="daily-check" aria-label="Daily check" hidden={iso > clock.today}>
	<div class="daily-buttons"><button id="daily-screens" class="text-button" type="button" aria-pressed={screens} onclick={() => save(night, { screens: !screens })}>{screens ? '✓ ' : ''}Screens off last night</button></div>
	<p id="daily-status" class="daily-status" role="status">{status}</p>
</section>
