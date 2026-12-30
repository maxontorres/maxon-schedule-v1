<script lang="ts">
	import { auth } from '#lib/data/auth.svelte.ts';

	let setup = $state.raw<{ qr: string; secret: string } | null>(null);
	let code = $state(''), message = $state(''), problem = $state(''), busy = $state(false), removing = $state(false);

	async function run(action: () => Promise<void>) {
		busy = true;
		message = problem = '';
		try { await action(); } catch (error) { problem = (error as Error).message; }
		busy = false;
	}
	const start = () => run(async () => { setup = await auth.enrollTotp(); });
	const confirm = (event: SubmitEvent) => {
		event.preventDefault();
		void run(async () => {
			try { await auth.confirmTotp(code); } finally { code = ''; }
			setup = null;
			message = 'Two-factor login is on.';
		});
	};
	const remove = () => run(async () => {
		await auth.removeTotp();
		removing = false;
		message = 'Two-factor login is off.';
	});
</script>

<section class="panel" aria-labelledby="two-factor-title">
	<h2 id="two-factor-title">Two-factor login</h2>
	{#if auth.hasTotp}
		<p>On. Signing in needs your password and a code from your authenticator app.</p>
		{#if removing}
			<p class="problem" role="alert">Your password alone will be enough to sign in.</p>
			<p class="actions">
				<button class="text-button" type="button" disabled={busy} onclick={remove}>Turn it off</button>
				<button class="text-button" type="button" disabled={busy} onclick={() => { removing = false; }}>Cancel</button>
			</p>
		{:else}
			<p class="actions"><button class="text-button" type="button" onclick={() => { removing = true; }}>Turn off</button></p>
		{/if}
	{:else if setup}
		<p>Scan this with an authenticator app, or type the key into it. Keep the key somewhere safe: without the app or the key you can't sign in.</p>
		<img src={setup.qr} alt="QR code for the authenticator app" width="180" height="180" />
		<p>Key: <code>{setup.secret}</code></p>
		<form onsubmit={confirm}>
			<label>6-digit code from the app
				<input bind:value={code} class="student-input" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]*" maxlength="7" required />
			</label>
			<p class="actions">
				<button class="text-button" type="submit" disabled={busy}>Confirm</button>
				<button class="text-button" type="button" disabled={busy} onclick={() => { setup = null; problem = ''; }}>Cancel</button>
			</p>
		</form>
	{:else}
		<p>Off. Turn it on to also ask for a code from an authenticator app when you sign in.</p>
		<p class="actions"><button class="text-button" type="button" disabled={busy} onclick={start}>Set up</button></p>
	{/if}
	<p role="status" hidden={!message}>{message}</p>
	{#if problem}<p class="problem" role="alert">{problem}</p>{/if}
</section>

<style>
	img { background: #fff; padding: 8px; }
	code { font-size: 15px; user-select: all; overflow-wrap: anywhere; }
	form { display: grid; gap: 10px; }
	label { display: grid; gap: 4px; }
	input { min-height: 44px; width: 100%; max-width: 200px; font-size: 16px; }
</style>
