<script lang="ts">
	import { auth } from '#lib/data/auth.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import NotificationSettings from '#lib/native/NotificationSettings.svelte';
	import { forgetBooks } from '#lib/data/books.ts';
	import AccountForms from './AccountForms.svelte';
	import AlcoholSection from './AlcoholSection.svelte';
	import BackupSection from './BackupSection.svelte';
	import BooksSection from './BooksSection.svelte';
	import ImportSection from './ImportSection.svelte';
	import TwoFactorSection from './TwoFactorSection.svelte';
	import WeightSection from './WeightSection.svelte';
	import { applyTheme, currentTheme, themes, type Theme } from './theme.ts';

	let theme = $state(currentTheme());
	// The import stays in its place after it has filled the account.
	let importFirst = $state(false);
	$effect(() => { if (store.empty) importFirst = true; });

	const changes = $derived(store.sync.pending === 1 ? '1 change' : `${store.sync.pending} changes`);
	let syncing = $state(false);
	async function run(action: () => Promise<void>) {
		syncing = true;
		await action().finally(() => { syncing = false; });
	}

	let leaving = $state(false);
	async function signOut(force = false) {
		if (!force) await store.flush();
		if (!force && store.sync.pending) { leaving = true; return; }
		// First, so nothing private is left if the app is closed while signing out.
		store.clear();
		await forgetBooks();
		await auth.signOut();
	}
</script>

<svelte:head><title>Settings · Maxon Agenda</title></svelte:head>

<div class="shell settings-page">
	<header class="top">
		<h1>Settings</h1>
		<div class="top-actions">
			{#if !store.empty}<a class="text-button" href="/edit">Edit schedule</a>{/if}
			<a class="text-button" href="/">Back to schedule</a>
		</div>
	</header>

	{#if importFirst}<ImportSection />{/if}
	{#if store.ready && !store.empty}<WeightSection /><AlcoholSection />{/if}

	<section class="panel" aria-labelledby="theme-title">
		<h2 id="theme-title">Theme</h2>
		<fieldset class="theme-picker">
			<legend>Theme</legend>
			{#each Object.entries(themes) as [name, { title, note }] (name)}
				<label class="theme-option">
					<input type="radio" name="theme" value={name} bind:group={theme} onchange={() => applyTheme(name as Theme)} />
					<span class="theme-swatch theme-swatch--{name}" aria-hidden="true"></span>
					<span><strong>{title}</strong><small>{note}</small></span>
				</label>
			{/each}
		</fieldset>
		<p class="settings-note">Saved on this device.</p>
	</section>

	<section class="panel" id="sync" aria-labelledby="sync-title">
		<h2 id="sync-title">Sync</h2>
		<div role="status">
			{#if store.sync.state === 'synced'}<p>{store.ready ? 'Everything is saved and synced.' : 'Loading your schedule…'}</p>
			{:else if store.sync.state === 'pending'}<p>Saving {changes}…</p>
			{:else}
				<p class={{ problem: store.sync.state === 'error' }}>{store.sync.message}</p>
				{#if store.sync.pending}
					<p>{changes} {store.sync.pending === 1 ? 'is' : 'are'} waiting on this device.{store.sync.state === 'offline' ? ' They sync on their own when the server answers.' : ' Later changes wait until this one is sent or discarded.'}</p>
				{/if}
			{/if}
		</div>
		{#if store.sync.state === 'offline' || store.sync.state === 'error'}
			<p class="actions">
				<button class="text-button" type="button" disabled={syncing} onclick={() => run(() => store.load())}>Try again</button>
				{#if store.sync.state === 'error' && store.sync.pending}
					<button class="text-button" type="button" disabled={syncing} onclick={() => run(() => store.discard())}>Discard this change</button>
				{/if}
			</p>
		{/if}
	</section>

	<NotificationSettings />
	<BooksSection />
	<BackupSection />
	{#if !importFirst}<ImportSection />{/if}
	<TwoFactorSection />

	<section class="panel" aria-labelledby="account-title">
		<h2 id="account-title">Account</h2>
		<p class="email">{auth.user?.email}</p>
		<AccountForms />
		{#if leaving}
			<p class="problem" role="alert">{changes} {store.sync.pending === 1 ? 'has' : 'have'} not synced yet. Signing out deletes {store.sync.pending === 1 ? 'it' : 'them'} from this device.</p>
			<p class="actions">
				<button class="text-button" type="button" onclick={() => signOut(true)}>Sign out anyway</button>
				<button class="text-button" type="button" onclick={() => { leaving = false; }}>Cancel</button>
			</p>
		{:else}
			<p class="actions"><button class="text-button" type="button" onclick={() => signOut()}>Sign out</button></p>
		{/if}
	</section>
</div>

<style>
	.settings-page { display: grid; gap: 12px; }
	.settings-page :global(.top) { margin: 0; }
	.settings-page > :global(section) { min-width: 0; padding: 12px 14px 14px; background: var(--face); color: var(--ink); box-shadow: var(--raised); }
	.settings-page :global(.panel) { display: grid; gap: 10px; font-size: 14px; }
	.settings-page :global(h2) { font-size: 16px; }
	.settings-page :global(.actions) { display: flex; flex-wrap: wrap; gap: 8px; }
	.settings-page :global(a.text-button), .settings-page :global(label.text-button) { display: inline-flex; align-items: center; }
	.settings-page :global(label.text-button input) { position: absolute; width: 1px; height: 1px; opacity: 0; }
	.settings-page :global(label.text-button) { position: relative; }
	.settings-page :global(label.text-button:has(input:focus-visible)) { outline: 1px dotted currentColor; outline-offset: -4px; }
	.settings-page :global(label.text-button:has(input:disabled)) { opacity: .6; cursor: default; }
	.settings-page :global(.problem) { font-weight: 700; }
	.settings-page :global(.panel > [role='status']:empty) { display: none; }
	.settings-page :global(ul) { margin: 0; padding-left: 20px; }
	.settings-page :global(p), .settings-page :global(li) { overflow-wrap: anywhere; }
	legend { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
	.settings-note { margin: 0; }
</style>
