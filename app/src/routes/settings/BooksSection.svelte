<script lang="ts">
	import { Capacitor } from '@capacitor/core';
	import { uploadBooks, type UploadProgress, type UploadResult } from '#lib/data/books.ts';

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
</section>

<style>
	progress { display: block; width: 100%; height: 20px; margin-top: 6px; accent-color: var(--select); }
</style>
