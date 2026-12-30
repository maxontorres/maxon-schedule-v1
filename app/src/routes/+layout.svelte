<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import WeekTextDialog from '#lib/components/WeekTextDialog.svelte';
	import { auth } from '#lib/data/auth.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import sprite from '#lib/generated/sprite.html?raw';
	import { startNative } from '#lib/native/notifications.svelte.ts';
	import type { LayoutProps } from './$types';
	import { colorBrowserBar } from './settings/theme.ts';

	let { children }: LayoutProps = $props();
	const route = $derived(page.route.id);
	const userId = $derived(auth.user && !auth.needsCode ? auth.user.id : '');
	const failing = $derived(store.sync.state === 'offline' || store.sync.state === 'error');
	const waiting = $derived(store.sync.pending === 1 ? '1 change is waiting to sync.' : store.sync.pending ? `${store.sync.pending} changes are waiting to sync.` : '');

	$effect(() => {
		if (!auth.ready) return;
		if (!userId && route !== '/login') void goto('/login', { replace: true });
		else if (userId && route === '/login') void goto('/', { replace: true });
	});
	$effect(() => { if (userId) untrack(() => void store.load()); });
	$effect(() => {
		colorBrowserBar();
		return startNative();
	});
</script>

{@html sprite}
{#if route === '/login'}
	{#if !userId}{@render children()}{/if}
{:else if userId}
	{#if store.ready || route === '/settings'}
		{@render children()}
		{#if store.ready}<WeekTextDialog />{/if}
	{:else}
		<div class="shell">
			<p class="schedule-message" role="status">{failing ? `${store.sync.message} Your schedule is not on this device yet.` : 'Loading schedule…'}</p>
			<p class="start-actions">
				{#if failing}<button class="text-button" type="button" onclick={() => store.load()}>Try again</button>{/if}
				<a class="text-button" href="/settings">Settings</a>
			</p>
		</div>
	{/if}
	{#if failing && store.ready && route !== '/settings'}
		<div class="sync-notice" role="status">
			<p>{store.sync.state === 'error' ? 'A change could not sync.' : `${store.sync.message} ${waiting || 'Showing the last synced schedule.'}`}</p>
			<a class="text-button" href="/settings#sync">Details</a>
		</div>
	{/if}
{/if}

<style>
	a.text-button { display: inline-flex; align-items: center; }
	.start-actions { display: flex; gap: 8px; margin-top: 12px; }
	.sync-notice {
		position: fixed; z-index: 20; left: 50%; bottom: max(8px, env(safe-area-inset-bottom)); translate: -50%;
		display: flex; align-items: center; justify-content: space-between; gap: 12px; width: min(656px, calc(100% - 16px));
		padding: 6px 6px 6px 12px; background: var(--face); color: var(--ink); box-shadow: var(--raised); font-size: 14px;
	}
</style>
