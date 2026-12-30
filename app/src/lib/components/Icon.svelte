<script lang="ts">
	import { activityArt, kingdomFallbackArt, lockInFallbackArt } from '#lib/domain/art.ts';

	let { activity, icon }: { activity: { id?: string; icon: string; color: string }; icon?: string } = $props();
	const name = $derived(icon ?? activity.icon);
	const art = $derived(activityArt[name]);
	const size = $derived(art?.size ?? 256);
	const kingdom = $derived(art ? undefined : kingdomFallbackArt(activity.id, name));
	const lockIn = $derived(art ? art.lockIn : lockInFallbackArt(activity.id, name));
</script>

<span class={['icon', `icon--${activity.color}`, art && 'icon--art', kingdom && 'icon--kingdom-art', lockIn && 'icon--lock-in-art']} aria-hidden="true">
	{#if art}
		<picture class={art.kingdom ? 'activity-art--default' : undefined}>
			{#if art.still}<source media="(prefers-reduced-motion: reduce)" srcset={art.still} />{/if}
			<img src={art.src} alt="" width={size} height={size} />
		</picture>
		<!-- Themed art stays outside the default picture's reduced-motion sources. -->
		{#if art.kingdom}
			<picture class="activity-art--kingdom"><img src={art.kingdom} alt="" width={size} height={size} /></picture>
		{/if}
		{#if art.lockIn}
			<picture class="activity-art--lock-in">
				{#if art.lockInStill}<source media="(prefers-reduced-motion: reduce)" srcset={art.lockInStill} />{/if}
				<img src={art.lockIn} alt="" width="256" height="256" />
			</picture>
		{/if}
	{:else}
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" focusable="false"><use href="#icon-{name}" /></svg>
		{#if kingdom}<img src={kingdom} alt="" width="256" height="256" />{/if}
		{#if lockIn}<img class="activity-art--lock-in" src={lockIn} alt="" width="256" height="256" />{/if}
	{/if}
</span>

<style>
	/* lock-in.css lightens the edge of these two by their version 1 paths, which had no leading slash. */
	:global([data-theme='lock-in']) .icon img:is([src='/icons/black-shaker.png'], [src='/icons/americano.png']) {
		filter: drop-shadow(1px 0 #a0a49e) drop-shadow(-1px 0 #a0a49e) drop-shadow(0 1px #a0a49e) drop-shadow(0 -1px #a0a49e);
	}
</style>
