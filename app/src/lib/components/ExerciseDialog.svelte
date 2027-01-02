<script lang="ts">
	import BenchAngle from '#lib/components/BenchAngle.svelte';
	import Modal from '#lib/components/Modal.svelte';
	import { benchAngles, exerciseArt } from '#lib/domain/art.ts';
	import { totalWeightText } from '#lib/domain/workouts.ts';
	import type { Exercise } from '#lib/types.ts';

	let { exercise, index, count, open = $bindable(false) }: { exercise: Exercise | null; index: number; count: number; open?: boolean } = $props();

	const art = $derived(exercise ? exerciseArt[exercise.name] : undefined);
	const angle = $derived(exercise ? benchAngles[exercise.name] : undefined);
	const total = $derived(exercise ? totalWeightText(exercise.name, exercise.load) : '');
	const stats = $derived(
		([['Load', exercise?.load], ['Sets × reps', exercise?.sets], ['Rest', exercise?.rest], ['Before next exercise', exercise?.transition], ['Progression', exercise?.change]] as const).filter(([, value]) => value)
	);
</script>

<Modal id="exercise-dialog" title={exercise?.name ?? 'Exercise details'} bind:open>
	<div class="exercise-detail-body">
		<div class="exercise-detail-art">
			{#if art}
				<picture>
					<source media="(prefers-reduced-motion: reduce)" srcset={art.still ?? art.src} />
					<img id="exercise-detail-image" src={art.src} alt={art.alt} />
				</picture>
			{/if}
		</div>
		<div class="exercise-detail-info">
			<p id="exercise-position" class="workout-eyebrow">Exercise {index + 1} of {count}</p>
			<dl id="exercise-detail-stats">
				{#each stats as [label, value] (label)}
					<div><dt>{label}</dt><dd>{value}</dd></div>
				{/each}
			</dl>
			<h3>Technique notes</h3>
			{#if total}<p id="exercise-detail-total">{total}</p>{/if}
			{#if exercise?.tip || !(angle || total)}<p id="exercise-detail-tip">{exercise?.tip || 'No technique notes added yet.'}</p>{/if}
			{#if angle}<BenchAngle {angle} />{/if}
		</div>
	</div>
</Modal>
