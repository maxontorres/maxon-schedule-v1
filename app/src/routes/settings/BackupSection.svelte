<script lang="ts">
	import { Capacitor } from '@capacitor/core';
	import { download, exportBackup, readBackup, restoreTables } from '#lib/data/backup.ts';
	import type { Tables } from '#lib/types.ts';

	const phone = Capacitor.isNativePlatform(); // a WebView ignores downloads
	let message = $state(''), problem = $state(''), busy = $state(false);
	let chosen = $state.raw<{ name: string; tables: Tables } | null>(null);

	async function run(action: () => Promise<void>) {
		busy = true;
		message = problem = '';
		try { await action(); } catch (error) { problem = (error as Error).message; }
		busy = false;
	}
	const save = () => run(async () => {
		const { text, from } = await exportBackup();
		download(text, `maxon-agenda-backup-${new Date().toLocaleDateString('en-CA')}.json`);
		message = from === 'server' ? 'Backup downloaded.' : "Backup downloaded from this device's copy. Changes made on other devices may be missing.";
	});
	const choose = (event: Event & { currentTarget: HTMLInputElement }) => run(async () => {
		const input = event.currentTarget, file = input.files?.[0];
		chosen = null;
		if (!file) return;
		const text = await file.text();
		input.value = '';
		chosen = { name: file.name, tables: readBackup(text) };
	});
	const restore = () => run(async () => {
		if (!chosen) return;
		await restoreTables(chosen.tables);
		chosen = null;
		message = 'Backup restored.';
	});
</script>

<section class="panel" aria-labelledby="backup-title">
	<h2 id="backup-title">Backup</h2>
	<p>A backup is one private file with your schedule, students, marks and workout logs. It does not hold the book files.{phone ? ' Export it from a computer.' : ''}</p>
	<p class="actions">
		{#if !phone}<button class="text-button" type="button" disabled={busy} onclick={save}>Export backup</button>{/if}
		<label class="text-button">Restore backup<input type="file" accept=".json,application/json" disabled={busy} onchange={choose} /></label>
	</p>
	{#if chosen}
		<p class="problem" role="alert">Restoring {chosen.name} replaces everything in this account with its {chosen.tables.activities.length} activities, {chosen.tables.students.length} students and {chosen.tables.workout_sessions.length} workout logs. This can't be undone.</p>
		<p class="actions">
			<button class="text-button" type="button" disabled={busy} onclick={restore}>{busy ? 'Restoring…' : 'Replace everything'}</button>
			<button class="text-button" type="button" disabled={busy} onclick={() => { chosen = null; }}>Cancel</button>
		</p>
	{/if}
	<p role="status" hidden={!message}>{message}</p>
	{#if problem}<p class="problem" role="alert">{problem}</p>{/if}
</section>
