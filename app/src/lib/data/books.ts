import { Capacitor } from '@capacitor/core';
import { auth } from './auth.svelte.ts';
import { supabase } from './supabase.ts';

export const maxBookSize = 50 * 1024 * 1024; // the free plan's limit for one file
const bucket = () => supabase.storage.from('books');
const objectPath = (path: string) => `${auth.user?.id}/${path}`;
const isPage = (path: string) => /\.html?$/i.test(path);

// A link that works for 12 hours, long enough for a class with audio.
export async function bookUrl(path: string): Promise<string> {
	const { data, error } = await bucket().createSignedUrl(objectPath(path), 12 * 60 * 60);
	if (error) throw new Error(/not.?found/i.test(error.message) ? 'This file is not uploaded yet. Upload your books in Settings.' : 'Could not open this file. Check your connection.');
	return data.signedUrl;
}
// Storage serves pages as plain text, so a web page book is fetched and opened from this app instead.
// Its "../console.css" links point at version 1's files, which this app serves too.
export async function pageUrl(path: string): Promise<string> {
	const response = await fetch(await bookUrl(path));
	if (!response.ok) throw new Error('Could not open this file. Check your connection.');
	const html = (await response.text()).replace(/((?:href|src)=")\.\.\//g, `$1${location.origin}/`);
	const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
	return url;
}

// The phone app has no tabs to open a page in.
function showInDialog(url: string) {
	const dialog = document.createElement('dialog'), close = document.createElement('button'), frame = document.createElement('iframe');
	dialog.className = 'exercise-dialog';
	dialog.setAttribute('aria-label', 'Book');
	dialog.style.cssText = 'width:100%;max-width:none;height:100dvh;max-height:none;padding:env(safe-area-inset-top) 0 0';
	close.className = 'workout-close';
	close.type = 'button';
	close.textContent = 'Close';
	close.style.cssText = 'height:44px;width:100%';
	close.addEventListener('click', () => dialog.close());
	frame.src = url;
	frame.title = 'Book';
	frame.style.cssText = 'display:block;width:100%;height:calc(100% - 44px);border:0;background:#fff';
	dialog.append(close, frame);
	dialog.addEventListener('close', () => dialog.remove());
	document.body.append(dialog);
	dialog.showModal();
}

// Call it straight from a click: browsers block a tab that is opened after waiting, so it opens first and loads after.
export async function openBook(path: string): Promise<void> {
	const native = Capacitor.isNativePlatform();
	const tab = native ? null : window.open('', '_blank');
	if (tab) tab.document.title = 'Opening book…';
	try {
		const url = await (isPage(path) ? pageUrl(path) : bookUrl(path));
		if (tab) {
			tab.opener = null;
			tab.location.replace(url);
		} else if (native && isPage(path)) showInDialog(url);
		else window.open(url, '_blank', 'noopener');
	} catch (error) {
		tab?.close();
		throw error;
	}
}

export interface UploadProgress { done: number; total: number }
export interface UploadResult { uploaded: number; skipped: number; tooBig: string[]; failed: { path: string; message: string }[] }

// "Documents/agenda/books/audio/1.mp3" is stored as "books/audio/1.mp3", the path version 1 uses.
export function bookPath(file: File): string | null {
	const parts = (file.webkitRelativePath || file.name).split('/'), from = parts.indexOf('books');
	if (from < 0 || from === parts.length - 1 || parts.at(-1)!.startsWith('.') || /^(thumbs\.db|desktop\.ini)$/i.test(parts.at(-1)!)) return null;
	return parts.slice(from).join('/');
}
async function storedSizes(folder: string, sizes = new Map<string, number>()): Promise<Map<string, number>> {
	for (let offset = 0; ; offset += 1000) {
		const { data, error } = await bucket().list(objectPath(folder), { limit: 1000, offset });
		if (error) throw new Error("Can't read the uploaded books. Check your connection and try again.");
		for (const entry of data) {
			if (entry.id) sizes.set(`${folder}/${entry.name}`, entry.metadata?.size ?? -1);
			else await storedSizes(`${folder}/${entry.name}`, sizes); // a folder
		}
		if (data.length < 1000) return sizes;
	}
}
// Uploads a chosen "books" folder, three files at a time. Files already stored with the same size are skipped.
export async function uploadBooks(files: Iterable<File>, onProgress: (progress: UploadProgress) => void = () => {}): Promise<UploadResult> {
	const found = [...files].map((file) => ({ file, path: bookPath(file) })).filter((entry): entry is { file: File; path: string } => !!entry.path);
	if (!found.length) throw new Error('Choose the folder named "books" from version 1.');
	const stored = await storedSizes('books');
	const result: UploadResult = { uploaded: 0, skipped: 0, tooBig: [], failed: [] };
	const waiting = found.filter(({ file, path }) => {
		if (file.size > maxBookSize) { result.tooBig.push(path); return false; }
		if (stored.get(path) === file.size) { result.skipped++; return false; }
		return true;
	});
	const total = waiting.length;
	let done = 0;
	onProgress({ done, total });
	const work = async () => {
		for (let next = waiting.shift(); next; next = waiting.shift()) {
			const { error } = await bucket().upload(objectPath(next.path), next.file, { upsert: true, contentType: next.file.type || 'application/octet-stream' });
			if (error) result.failed.push({ path: next.path, message: error.message });
			else result.uploaded++;
			onProgress({ done: ++done, total });
		}
	};
	await Promise.all([work(), work(), work()]);
	return result;
}
