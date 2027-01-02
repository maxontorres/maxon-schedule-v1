<script lang="ts">
	import { auth } from '#lib/data/auth.svelte.ts';

	let editing = $state<'email' | 'password' | null>(null);
	let email = $state(''), current = $state(''), password = $state(''), repeat = $state('');
	let message = $state(''), problem = $state(''), busy = $state(false);

	function show(form: typeof editing) {
		editing = form;
		email = current = password = repeat = message = problem = '';
	}
	async function run(event: SubmitEvent, action: () => Promise<string>) {
		event.preventDefault();
		busy = true;
		problem = '';
		try {
			const done = await action();
			show(null);
			message = done;
		} catch (error) { problem = (error as Error).message; }
		busy = false;
	}
	const saveEmail = (event: SubmitEvent) => run(event, async () => ((await auth.changeEmail(email.trim())) ? 'Check your email.' : 'Email changed.'));
	const savePassword = (event: SubmitEvent) => run(event, async () => {
		if (password !== repeat) throw new Error("The new passwords don't match.");
		await auth.changePassword(current, password);
		return 'Password changed.';
	});
	const focus = (node: HTMLElement) => node.focus();
</script>

{#if auth.user?.new_email}
	<p>Waiting for you to open the link sent to {auth.user.new_email}. Until then, sign in with {auth.user.email}.</p>
{/if}
{#if editing === 'email'}
	<form onsubmit={saveEmail}>
		<label>New email
			<input {@attach focus} bind:value={email} class="student-input" type="email" autocomplete="email" required />
		</label>
		<p class="actions">
			<button class="text-button" type="submit" disabled={busy}>Save email</button>
			<button class="text-button" type="button" disabled={busy} onclick={() => show(null)}>Cancel</button>
		</p>
	</form>
{:else if editing === 'password'}
	<form onsubmit={savePassword}>
		<input type="hidden" name="username" autocomplete="username" value={auth.user?.email} />
		<label>Current password
			<input {@attach focus} bind:value={current} class="student-input" type="password" autocomplete="current-password" required />
		</label>
		<label>New password, at least 8 characters
			<input bind:value={password} class="student-input" type="password" autocomplete="new-password" minlength="8" required />
		</label>
		<label>New password again
			<input bind:value={repeat} class="student-input" type="password" autocomplete="new-password" minlength="8" required />
		</label>
		<p class="actions">
			<button class="text-button" type="submit" disabled={busy}>Save password</button>
			<button class="text-button" type="button" disabled={busy} onclick={() => show(null)}>Cancel</button>
		</p>
	</form>
{:else}
	<p class="actions">
		<button class="text-button" type="button" onclick={() => show('email')}>Change email</button>
		<button class="text-button" type="button" onclick={() => show('password')}>Change password</button>
	</p>
{/if}
<p role="status" hidden={!message}>{message}</p>
{#if problem}<p class="problem" role="alert">{problem}</p>{/if}

<style>
	form { display: grid; gap: 10px; }
	label { display: grid; gap: 4px; }
	input { min-height: 44px; width: 100%; max-width: 340px; font-size: 16px; }
</style>
