<script lang="ts">
	import WeightDialog from '#lib/components/WeightDialog.svelte';
	import { setDaily } from '#lib/data/actions.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { formatClassDate, isIso } from '#lib/domain/dates.ts';
	import type { Iso } from '#lib/types.ts';
	import { clock } from '#lib/ui.svelte.ts';

	let day = $derived(clock.today);
	let text = $state(''), status = $state(''), help = $state(false);
	const saved = $derived(store.log[day]?.daily?.weight);
	const recent = $derived(Object.keys(store.log).filter((iso) => store.log[iso].daily?.weight).sort().reverse().slice(0, 7));

	function set(iso: Iso, weight: number | null, message: string) {
		try { setDaily(iso, { weight }); } catch { status = 'Could not save. Please try again.'; return false; }
		status = message;
		return true;
	}
	function save(event: SubmitEvent) {
		event.preventDefault();
		const typed = text.trim().replace(',', '.'), value = Number(typed);
		if (!isIso(day) || day > clock.today) { status = 'Choose today or an earlier date.'; return; }
		if (!/^\d+(\.\d+)?$/.test(typed) || value < 30 || value > 300) { status = 'Enter your weight in kg, for example 80.5.'; return; }
		const weight = Math.round(value * 10) / 10;
		if (set(day, weight, `Saved ${weight} kg for ${formatClassDate(day)}.`)) text = '';
	}
</script>

<section class="panel" id="weight" aria-labelledby="weight-title">
	<h2 id="weight-title">Log weight</h2>
	<form onsubmit={save}>
		<label>Day <input id="weight-day" class="student-input" type="date" required max={clock.today} bind:value={day} /></label>
		<label>Weight (kg) <input id="weight-kg" class="student-input" type="text" inputmode="decimal" autocomplete="off" placeholder={saved ? String(saved) : '80.0'} bind:value={text} /></label>
		<button class="text-button" type="submit">{saved ? 'Replace' : 'Save'}</button>
		<button class="text-button" type="button" aria-haspopup="dialog" aria-controls="weight-dialog" onclick={() => { help = true; }}>Tips</button>
	</form>
	<div role="status">{#if status}<p>{status}</p>{/if}</div>
	{#if recent.length}
		<ul aria-label="Latest weights">
			{#each recent as iso (iso)}
				<li><span>{formatClassDate(iso)}</span><strong>{store.log[iso].daily?.weight} kg</strong><button class="text-button" type="button" aria-label="Remove the weight for {formatClassDate(iso)}" onclick={() => set(iso, null, `Removed the weight for ${formatClassDate(iso)}.`)}>Remove</button></li>
			{/each}
		</ul>
	{/if}
</section>
<WeightDialog bind:open={help} />

<style>
	form { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; }
	label { display: grid; gap: 4px; }
	input { min-width: 0; min-height: 44px; font-size: 16px; }
	#weight-kg { width: 100px; }
	section ul[aria-label] { display: grid; gap: 6px; padding: 0; list-style: none; }
	li { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: 12px; }
</style>
