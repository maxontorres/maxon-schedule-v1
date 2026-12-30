<script lang="ts">
	import { setDaily } from '#lib/data/actions.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { shiftDay } from '#lib/domain/dates.ts';
	import { clock, view } from '#lib/ui.svelte.ts';

	let { onhelp }: { onhelp: () => void } = $props();
	const iso = $derived(view.displayedDay), night = $derived(shiftDay(iso, -1));
	const food = $derived(!!store.log[iso]?.daily?.food), screens = $derived(!!store.log[night]?.daily?.screens);
	const weight = $derived(store.log[iso]?.daily?.weight);
	const savedText = $derived(weight ? String(weight) : '');
	// Both start over when the shown day changes.
	let text = $derived.by(() => { void iso; return savedText; });
	let status = $derived.by(() => { void iso; return ''; });

	function save(day: string, patch: Parameters<typeof setDaily>[1], message = '') {
		try { setDaily(day, patch); } catch { status = 'Could not save. Please try again.'; return; }
		status = message;
	}
	function saveWeight(event: SubmitEvent) {
		event.preventDefault();
		const typed = text.trim().replace(',', '.');
		if (!typed) { save(iso, { weight: null }, 'Weight removed.'); return; }
		const value = Number(typed);
		if (!/^\d+(\.\d+)?$/.test(typed) || value < 30 || value > 300) { status = 'Enter your weight in kg, for example 80.5.'; return; }
		const rounded = Math.round(value * 10) / 10;
		save(iso, { weight: rounded }, 'Weight saved.');
		text = String(rounded);
	}
</script>

<section id="daily-check" class="daily-check" aria-label="Daily check" hidden={iso > clock.today}>
	<form id="daily-weight-form" class="daily-weight" onsubmit={saveWeight}><label for="daily-weight">Body weight (kg)</label><button id="weight-help" class="text-button weight-help" type="button" aria-label="How to log your weight" title="How to log your weight" aria-haspopup="dialog" aria-controls="weight-dialog" onclick={onhelp}><svg viewBox="0 0 16 16" aria-hidden="true"><path fill-rule="evenodd" d="M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zM7 3h2v2H7zM6 6h3v5h1v2H6v-2h1V8H6z" /></svg></button><input id="daily-weight" class="student-input" type="text" inputmode="decimal" autocomplete="off" placeholder="80.0" bind:value={text} /><button class="text-button" type="submit">Save</button></form>
	<div class="daily-buttons"><button id="daily-food" class="text-button" type="button" aria-pressed={food} onclick={() => save(iso, { food: !food })}>{food ? '✓ ' : ''}Food on target</button><button id="daily-screens" class="text-button" type="button" aria-pressed={screens} onclick={() => save(night, { screens: !screens })}>{screens ? '✓ ' : ''}Screens off last night</button></div>
	<p id="daily-status" class="daily-status" role="status">{status}</p>
</section>
