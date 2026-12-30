<script lang="ts">
	import { Capacitor } from '@capacitor/core';
	import Modal from '#lib/components/Modal.svelte';
	import { store } from '#lib/data/store.svelte.ts';
	import { formatClassDate, shiftDay } from '#lib/domain/dates.ts';
	import { buildFitnessReport, buildRoutineText, buildWeekText } from '#lib/domain/reports.ts';
	import { clock, weekText } from '#lib/ui.svelte.ts';

	const native = Capacitor.isNativePlatform();
	let output = $state<HTMLTextAreaElement>();
	const text = $derived.by(() => {
		if (!weekText.open || !store.routine) return '';
		return weekText.report
			? buildFitnessReport(store.routine, weekText.monday, clock.today, store.log, store.targets)
			: buildWeekText(store.routine, weekText.monday, weekText.trainingOnly, store.log, store.targets);
	});
	// A message belongs to the text it was about, so it goes away when the text changes.
	let status = $state.raw({ text: '', message: '' });
	const message = $derived(status.text === text ? status.message : '');
	const say = (words: string) => (status = { text, message: words });

	function selectText() {
		output?.focus();
		output?.select();
		say(native ? 'Text selected. Tap Copy to copy it.' : 'Text selected. Press Ctrl+C (or tap Copy) to copy it.');
	}
	async function copy() {
		try {
			await navigator.clipboard.writeText(text);
			say('Copied.');
		} catch {
			selectText();
		}
	}
	async function save(content: string, filename: string) {
		if (!native) {
			const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
			const link = document.createElement('a');
			link.href = url;
			link.download = filename;
			document.body.appendChild(link);
			link.click();
			link.remove();
			// Keep the URL alive long enough for the browser to begin the download.
			setTimeout(() => URL.revokeObjectURL(url), 1000);
			return;
		}
		// The Android WebView ignores blob downloads, so hand the text to another app or copy it.
		if (typeof navigator.share === 'function') {
			try {
				await navigator.share({ text: content });
				say('Shared.');
				return;
			} catch (error) {
				if (error instanceof DOMException && error.name === 'AbortError') {
					say('Not shared.');
					return;
				}
			}
		}
		try {
			await navigator.clipboard.writeText(content);
			say('Copied. The app cannot save files, so paste the text where you want to keep it.');
		} catch {
			if (content === text) selectText();
			else say('Could not copy the full routine. Open the agenda in a browser to download it.');
		}
	}
	const downloadText = () =>
		save(text, `maxon-${weekText.report ? 'fitness-report' : weekText.trainingOnly ? 'training' : 'week'}-${weekText.monday}.txt`);
	function downloadRoutine() {
		if (store.routine) void save(buildRoutineText(store.routine, store.log), 'maxon-os-schedule.txt');
	}
</script>

<Modal
	id="week-text-dialog"
	class="week-text-dialog"
	title={weekText.report ? 'Fitness report' : 'Week as text'}
	bind:open={weekText.open}
	onclose={() => say('')}>
	<div class="week-text-body">
		<div class="week-text-nav">
			<button id="week-text-previous" class="text-button" type="button" aria-label="Previous week" onclick={() => (weekText.monday = shiftDay(weekText.monday, -7))}>←</button>
			<strong id="week-text-range" aria-live="polite">{#if weekText.open}{formatClassDate(weekText.monday)} – {formatClassDate(shiftDay(weekText.monday, 6))}{/if}</strong>
			<button id="week-text-next" class="text-button" type="button" aria-label="Next week" onclick={() => (weekText.monday = shiftDay(weekText.monday, 7))}>→</button>
		</div>
		<label id="week-text-filter" class="week-text-filter" hidden={weekText.report}>
			<input id="week-text-training" type="checkbox" bind:checked={weekText.trainingOnly} /> Training only (gym and Muay Lao)
		</label>
		<textarea
			id="week-text-output"
			class={['week-text-output', weekText.report && 'is-report']}
			readonly
			spellcheck="false"
			aria-label="This week as plain text"
			value={text}
			bind:this={output}></textarea>
		<div class="students-tools">
			<button id="week-text-copy" class="text-button" type="button" onclick={copy}>Copy</button>
			<button id="week-text-download" class="text-button" type="button" onclick={downloadText}>{weekText.report ? 'Download report' : 'Download week'}</button>
			<button id="week-text-report" class="text-button" type="button" onclick={() => (weekText.report = !weekText.report)}>{weekText.report ? 'Week as text' : 'Fitness report'}</button>
			<button id="week-text-full" class="text-button" type="button" onclick={downloadRoutine}>Download full routine</button>
		</div>
		<p id="week-text-status" class="students-save-status" role="status">{message}</p>
	</div>
</Modal>
