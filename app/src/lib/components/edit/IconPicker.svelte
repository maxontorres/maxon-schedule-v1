<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { activityArt } from '#lib/domain/art.ts';
	import sprite from '#lib/generated/sprite.html?raw';

	let { icon = $bindable(), color, activityId }: { icon: string; color: string; activityId?: string } = $props();
	const icons = [...new Set([...Object.keys(activityArt), ...[...sprite.matchAll(/<symbol id="icon-([a-z-]+)"/g)].map((match) => match[1])])];
	const label = (name: string) => name[0].toUpperCase() + name.slice(1).replaceAll('-', ' ');
</script>

<fieldset>
	<legend>Icon</legend>
	<div class="edit-icons">
		{#each icons as name (name)}
			<label class="choice" title={label(name)}>
				<input type="radio" name="icon" value={name} bind:group={icon} required aria-label={label(name)} />
				<Icon activity={{ id: activityId, icon: name, color }} />
			</label>
		{/each}
	</div>
</fieldset>

<style>
	.edit-icons { display: grid; grid-template-columns: repeat(auto-fill, minmax(56px, 1fr)); gap: 6px; }
	/* Two classes: the shared form label style in edit/+layout.svelte is strong. */
	.edit-icons .choice { position: relative; margin: 0; display: grid; place-items: center; height: 60px; background: var(--field); box-shadow: var(--sunken); cursor: pointer; }
	.edit-icons .choice:has(input:checked) { outline: 3px solid var(--select); outline-offset: -3px; }
	.edit-icons .choice:has(input:focus-visible) { box-shadow: var(--sunken), 0 0 0 3px var(--ink); }
	input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
	.choice :global(.icon) { width: 40px; height: 40px; pointer-events: none; }
</style>
