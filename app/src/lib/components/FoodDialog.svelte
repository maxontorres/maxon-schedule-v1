<script lang="ts">
	import Modal from '#lib/components/Modal.svelte';
	import { foodFacts } from '#lib/domain/reports.ts';
	import type { FoodGroup } from '#lib/types.ts';

	let group = $state.raw<FoodGroup | null>(null), open = $state(false);
	export function show(next: FoodGroup) { group = next; open = true; }
</script>

<Modal id="food-dialog" class="food-dialog" title={group?.title ?? 'Swaps'} bind:open>
	<div class="food-body">
		<p id="food-note" hidden={!group?.note}>{group?.note ?? ''}</p>
		<!-- Foods without an amount, such as vegetables, fit in short columns. -->
		<ul id="food-list" class={['food-list', !group?.items.some((food) => food.amount) && 'food-list--names']}>
			{#each group?.items ?? [] as food}
				{const facts = $derived(foodFacts(food))}
				<li><strong>{food.name}</strong>{#if food.amount}<span class="food-amount">{food.amount}</span>{/if}{#if facts}<small>{facts}</small>{/if}</li>
			{/each}
		</ul>
	</div>
</Modal>
