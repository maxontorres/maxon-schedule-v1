<script lang="ts">
	import { auth } from '#lib/data/auth.svelte.ts';
	import { restoreTables } from '#lib/data/backup.ts';
	import { importV1, parseV1File, type V1Files, type V1Part } from '#lib/data/importV1.ts';
	import { store } from '#lib/data/store.svelte.ts';

	const parts: { part: V1Part; file: string; about: string }[] = [
		{ part: 'schedule', file: 'schedule.json', about: 'needed' },
		{ part: 'students', file: 'students.js', about: 'class lists and marks' },
		{ part: 'places', file: 'places.js', about: 'places' },
		{ part: 'books', file: 'books.js', about: 'class books' },
		{ part: 'workoutLog', file: 'workout-log.js', about: 'workout history and daily checks' }
	];
	const counted: [keyof ReturnType<typeof importV1>['tables'], string, string][] = [
		['activities', 'activity', 'activities'], ['classes', 'class', 'classes'], ['students', 'student', 'students'], ['books', 'book', 'books'],
		['workout_plans', 'workout plan', 'workout plans'], ['workout_sessions', 'workout log', 'workout logs'], ['daily_checks', 'daily check', 'daily checks']
	];
	let files = $state.raw<Partial<V1Files>>({});
	let problem = $state(''), done = $state(''), busy = $state(false), confirming = $state(false);

	const result = $derived.by(() => {
		if (!files.schedule || !auth.user) return null;
		try { return { ...importV1(files as V1Files, auth.user.id), error: '' }; }
		catch (error) { return { tables: null, warnings: [], error: (error as Error).message }; }
	});
	const summary = $derived(result?.tables ? counted.filter(([name]) => result.tables![name].length)
		.map(([name, one, many]) => `${result.tables![name].length} ${result.tables![name].length === 1 ? one : many}`).join(', ') : '');

	async function choose(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget, problems: string[] = [], added: Partial<Record<V1Part, unknown>> = {};
		done = '';
		confirming = false;
		for (const file of input.files ?? []) {
			try {
				const { part, value } = parseV1File(await file.text());
				added[part] = value;
			} catch (error) { problems.push(`${file.name}: ${(error as Error).message}`); }
		}
		files = { ...files, ...added } as Partial<V1Files>;
		problem = problems.join(' ');
		input.value = '';
	}
	async function start() {
		if (!result?.tables) return;
		busy = true;
		problem = '';
		try {
			await restoreTables(result.tables);
			done = `Imported ${summary}.${files.books?.length ? ' Next, upload your books folder under Books.' : ''}`;
			files = {};
		} catch (error) { problem = (error as Error).message; }
		busy = confirming = false;
	}
</script>

<section class="panel" aria-labelledby="import-title">
	<h2 id="import-title">Import from version 1</h2>
	<p>{store.empty ? 'Your account is empty. ' : ''}Choose the files from your version 1 folder to bring everything over.</p>
	<ul>
		{#each parts as { part, file, about } (part)}
			<li><strong>{file}</strong> ({about}){files[part] ? ': ready' : ''}</li>
		{/each}
	</ul>
	<p>If you changed students or logged workouts in the browser, first use "Download student backup" and "Download log backup" there, and choose those files.</p>
	<p class="actions">
		<label class="text-button">Choose files<input type="file" multiple accept=".json,.js" disabled={busy} onchange={choose} /></label>
		{#if result?.tables && !confirming}
			<button class="text-button" type="button" disabled={busy} onclick={() => { if (store.empty) void start(); else confirming = true; }}>{busy ? 'Importing…' : 'Import'}</button>
		{/if}
	</p>
	{#if summary}<p>Found {summary}.</p>{/if}
	{#each result?.warnings ?? [] as warning (warning)}<p>{warning}</p>{/each}
	{#if confirming}
		<p class="problem" role="alert">This account already has data. The import replaces all of it: schedule, students, marks and workout logs. Export a backup first if you want to keep it.</p>
		<p class="actions">
			<button class="text-button" type="button" disabled={busy} onclick={start}>{busy ? 'Importing…' : 'Replace everything'}</button>
			<button class="text-button" type="button" disabled={busy} onclick={() => { confirming = false; }}>Cancel</button>
		</p>
	{/if}
	{#if problem || result?.error}<p class="problem" role="alert">{problem || result?.error}</p>{/if}
	<div role="status">{#if done}<p>{done} <a class="text-button" href="/">Open schedule</a></p>{/if}</div>
</section>
