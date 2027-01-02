<script lang="ts">
	import { Capacitor } from '@capacitor/core';
	import { fileError } from '#lib/components/file-error.ts';
	import { countSaved, saveBooks, uploadBooks, type UploadProgress, type UploadResult } from '#lib/data/books.ts';
	import { store } from '#lib/data/store.svelte.ts';

	const phone = Capacitor.isNativePlatform(); // Android's file picker cannot hand a folder to a WebView
	let progress = $state<UploadProgress | null>(null), result = $state<UploadResult | null>(null), problem = $state('');

	async function upload(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget, files = [...(input.files ?? [])];
		if (!files.length) return;
		problem = '';
		result = null;
		progress = { done: 0, total: 0 };
		try { result = await uploadBooks(files, (next) => { progress = next; }); }
		catch (error) { problem = (error as Error).message; }
		progress = null;
		input.value = '';
		saved = await countSaved(bookFiles);
	}

	const bookFiles = $derived([...new Set(store.tables.books.map((book) => book.file_path))]);
	let saving = $state<UploadProgress | null>(null), saved = $state(0), saveProblem = $state('');
	$effect(() => { void countSaved(bookFiles).then((count) => { saved = count; }); });
	async function save() {
		saveProblem = '';
		saving = { done: 0, total: bookFiles.length };
		try { await saveBooks(bookFiles, (next) => { saving = next; }); }
		catch (error) { saveProblem = fileError(error); }
		saving = null;
		saved = await countSaved(bookFiles);
	}
</script>

<section class="panel" aria-labelledby="books-title">
	<h2 id="books-title">Books</h2>
	<p>Choose your "books" folder on a computer to upload the books and audio. Only you can open them. Files already uploaded are skipped.</p>
	{#if !phone}<p class="actions"><label class="text-button">Choose books folder<input type="file" webkitdirectory multiple disabled={!!progress} onchange={upload} /></label></p>{/if}
	{#if progress}
		<label>Uploading {progress.done} of {progress.total} files. Keep this page open.
			<progress value={progress.done} max={progress.total || 1}></progress>
		</label>
	{/if}
	<div role="status">
		{#if result}
			<p>{result.uploaded} uploaded, {result.skipped} already there.</p>
			{#if result.tooBig.length}<p class="problem">Over 50 MB, so not uploaded: {result.tooBig.join(', ')}</p>{/if}
			{#if result.failed.length}<p class="problem">Not uploaded: {result.failed.map((entry) => `${entry.path} (${entry.message})`).join(', ')}. Choose the folder again to retry.</p>{/if}
		{/if}
	</div>
	{#if problem}<p class="problem" role="alert">{problem}</p>{/if}
	{#if !phone && bookFiles.length}
		<p role="status">{saving ? `Saving book ${saving.done + 1} of ${saving.total}. Keep this page open.` : saved ? `${saved} of ${bookFiles.length} books saved on this device.` : 'Save the books on this device to open them at once, even offline. Audio is not included.'}</p>
		<p class="actions"><button class="text-button" type="button" disabled={!!saving} onclick={save}>{saved === bookFiles.length ? 'Save books again' : 'Save books on this device'}</button></p>
		{#if saveProblem}<p class="problem" role="alert">{saveProblem}</p>{/if}
	{/if}
</section>

<style>
	progress { display: block; width: 100%; height: 20px; margin-top: 6px; accent-color: var(--select); }
</style>
