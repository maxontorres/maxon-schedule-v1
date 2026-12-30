<script lang="ts">
	import { effortLabels, formatLoad, parseLoad, raiseLoad, stepsFor, stepText, type ProgressExercise } from '#lib/domain/workouts.ts';

	// onpick saves the weight, or clears it with null, and returns false when it could not.
	let { exercise, onpick }: { exercise: ProgressExercise; onpick: (load: string | null) => boolean } = $props();

	const increase = $derived(exercise.increase!);
	const picked = $derived(exercise.picked);
	const steps = $derived(stepsFor(increase)[0]);
	const best = $derived(stepsFor(increase)[1]);
	const customPicked = $derived(picked && !steps.some((step) => raiseLoad(increase, step) === picked) ? String(parseLoad(picked)?.value ?? '') : '');
	let typed = $state<string | null>(null);
	let error = $state('');

	function pick(load: string | null) {
		if (onpick(load)) {
			typed = null;
			error = '';
		} else error = 'Could not save. Allow browser storage and try again.';
	}
	function apply() {
		const value = (typed ?? customPicked).trim().replace(',', '.');
		if (!/^\d+(\.\d+)?$/.test(value) || !(Number(value) > 0)) {
			error = 'Enter a weight, for example 12.5.';
			return;
		}
		pick(formatLoad({ ...increase, value: Number(value) }));
	}
</script>

<div class="increase">
	<strong class="increase-title">Time to increase</strong>
	<p>Last time: {exercise.last?.load}{exercise.last?.effort ? ` (${effortLabels[exercise.last.effort]})` : ''}. Try {raiseLoad(increase, best)}.</p>
	<div class="increase-steps">
		{#each steps as step (step)}
			{const load = $derived(raiseLoad(increase, step))}
			<button
				type="button"
				class={['text-button', step === best && 'is-suggested']}
				aria-pressed={picked === load}
				aria-label="{exercise.name}: {load}{step === best ? ', suggested' : ''}"
				onclick={() => pick(picked === load ? null : load)}>{stepText(increase, step)}</button>
		{/each}
	</div>
	<div class="increase-custom">
		<input
			class="student-input"
			type="text"
			inputmode="decimal"
			placeholder="Other {increase.unit || 'setting'}"
			aria-label="{exercise.name}: other weight"
			bind:value={() => typed ?? customPicked, (value) => (typed = value)}
			onkeydown={(event) => {
				if (event.key !== 'Enter') return;
				event.preventDefault();
				apply();
			}} />
		<button type="button" class="text-button" aria-label="{exercise.name}: set other weight" onclick={apply}>Set</button>
	</div>
	<span class="effort-error" role="alert">{error}</span>
</div>
