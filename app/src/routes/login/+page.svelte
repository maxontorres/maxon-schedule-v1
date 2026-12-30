<script lang="ts">
	import { auth } from '#lib/data/auth.svelte.ts';

	let email = $state(''), password = $state(''), code = $state('');
	let message = $state(''), busy = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		message = '';
		try {
			if (auth.needsCode) await auth.verifyCode(code);
			else await auth.signIn(email.trim(), password);
			password = '';
		} catch (error) { message = (error as Error).message; }
		code = '';
		busy = false;
	}
	// The box appears in place of the one just used, so move the cursor there.
	const focus = (node: HTMLElement) => node.focus();
</script>

<svelte:head><title>Sign in · Maxon Agenda</title></svelte:head>

<main class="login shell">
	<section aria-labelledby="login-title">
		<h1 id="login-title">Maxon Agenda</h1>
		<form onsubmit={submit}>
			{#if auth.needsCode}
				<label>6-digit code from your authenticator app
					<input {@attach focus} bind:value={code} class="student-input" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]*" maxlength="7" required />
				</label>
			{:else}
				<label>Email
					<input bind:value={email} class="student-input" type="email" autocomplete="username" required />
				</label>
				<label>Password
					<input bind:value={password} class="student-input" type="password" autocomplete="current-password" required />
				</label>
			{/if}
			<p class="login-error" role="alert">{message}</p>
			<div class="login-actions">
				<button class="text-button" type="submit" disabled={busy}>{busy ? 'Checking…' : auth.needsCode ? 'Continue' : 'Sign in'}</button>
				{#if auth.needsCode}<button class="text-button" type="button" onclick={() => auth.signOut()}>Use another account</button>{/if}
			</div>
		</form>
	</section>
</main>

<style>
	.login { display: grid; min-height: 100dvh; place-content: center; grid-template-columns: min(380px, 100%); }
	section { padding: 3px; background: var(--face); color: var(--ink); box-shadow: var(--raised); }
	h1 { padding: 8px 12px; background: var(--title); color: #fff; font-size: 18px; }
	form { display: grid; gap: 14px; padding: 16px; }
	label { display: grid; gap: 4px; font-size: 14px; }
	input { width: 100%; min-height: 44px; font-size: 16px; }
	.login-actions { display: flex; flex-wrap: wrap; gap: 8px; }
	.login-error { font-size: 14px; font-weight: 700; }
	.login-error:empty { display: none; }
</style>
