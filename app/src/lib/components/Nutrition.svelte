<script module lang="ts">
	let open = $state(false);
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import { slide } from '#lib/components/slide.ts';
	import type { FoodGroup, PlatePart, Routine } from '#lib/types.ts';

	let { routine, onswap }: { routine: Routine; onswap: (group: FoodGroup) => void } = $props();
	let details: HTMLElement;
	let closing = $state(false), animating = false;

	async function toggle(event: Event) {
		event.preventDefault();
		if (animating) return;
		animating = true;
		if (!open) {
			open = true;
			await tick();
			await slide([details], true);
		} else {
			closing = true;
			await slide([details], false);
			open = false;
			closing = false;
		}
		animating = false;
	}
	// The slices follow food weight, with a thin gap between them. The list beside it names each part.
	function plateGradient(parts: PlatePart[]) {
		const total = parts.reduce((sum, part) => sum + part.grams, 0);
		let angle = 0;
		const stops = parts.flatMap((part) => {
			const start = angle;
			angle += part.grams / total * 360;
			const edge = (angle - 3).toFixed(1), end = angle.toFixed(1);
			return [`var(--plate-${part.color}) ${start.toFixed(1)}deg ${edge}deg`, `var(--field) ${edge}deg ${end}deg`];
		});
		return `conic-gradient(${stops.join(',')})`;
	}
</script>

{#snippet partLabel(part: PlatePart, swaps: string)}
	<span class="plate-swatch plate-swatch--{part.color}" aria-hidden="true"></span><span class="plate-label"><strong>{part.name}</strong> <small>{part.amount}</small></span> <span class="plate-swaps">{swaps}</span>
{/snippet}

<details class={['rules', closing && 'is-closing']} id="nutrition" {open} hidden={!routine.nutrition.length && !routine.plates.length}>
	<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
	<summary id="nutrition-toggle" onclick={toggle}>Nutrition<span class="toggle-icon" aria-hidden="true"></span></summary>
	<div id="nutrition-details" bind:this={details}>
		{#if routine.plates.length}
			<section class="plates">
				<h3>Plates</h3>
				<p class="plates-hint">Tap a part to see what can replace it. Weights are cooked.</p>
				{#each routine.plates as plate}
					<section class="plate">
						<div class="plate-heading"><h4>{plate.title}</h4>{#if plate.total}<p>{plate.total}</p>{/if}</div>
						<div class="plate-diagram" aria-hidden="true" style:background-image={plateGradient(plate.parts)}></div>
						<ul class="plate-parts">
							{#each plate.parts as part}
								{const group = $derived(routine.foodGroups.find((group) => group.id === part.swaps))}
								<li>
									{#if group}
										<button type="button" class="text-button plate-part" aria-haspopup="dialog" aria-controls="food-dialog" onclick={() => onswap(group)}>{@render partLabel(part, 'Swaps')}</button>
									{:else}
										<div class="plate-part">{@render partLabel(part, 'Fixed')}</div>
									{/if}
								</li>
							{/each}
						</ul>
					</section>
				{/each}
			</section>
		{/if}
		{#each routine.nutrition as group}
			<section><h3>{group.title}</h3><ul>{#each group.items as line}<li>{line}</li>{/each}</ul></section>
		{/each}
	</div>
</details>
