import { expect, test, vi } from 'vitest';
import { bookPath, countSaved, forgetBooks, openBook, saveBooks } from './books.ts';
import { supabase } from './supabase.ts';

test('book paths start at the books folder', () => {
	const path = (webkitRelativePath: string) => bookPath({ webkitRelativePath, name: webkitRelativePath.split('/').at(-1) } as File);
	expect(path('books/a book.pdf')).toBe('books/a book.pdf');
	expect(path('agenda/v1/books/audio/cd 1/1.mp3')).toBe('books/audio/cd 1/1.mp3');
	for (const skipped of ['other/a.pdf', 'books/.DS_Store', 'books/Thumbs.db', 'a.pdf']) expect(path(skipped)).toBeNull();
});

test('a saved book opens from this device, without the network, until it is forgotten', async () => {
	const kept = new Map<string, Response>();
	const cache = { match: async (key: string) => kept.get(key)?.clone(), put: async (key: string, value: Response) => void kept.set(key, value), delete: async (key: string) => kept.delete(key) };
	vi.stubGlobal('caches', { open: async () => cache, delete: async () => { kept.clear(); return true; } });
	const sign = vi.fn(async () => ({ data: { signedUrl: 'https://files.test/a' }, error: null }));
	vi.spyOn(supabase.storage, 'from').mockReturnValue({ createSignedUrl: sign } as never);
	const fetched = vi.fn(async () => new Response('pdf'));
	vi.stubGlobal('fetch', fetched);
	URL.createObjectURL = vi.fn(() => 'blob:book');
	const tab = { document: { title: '' }, opener: null, location: { replace: vi.fn() }, close: vi.fn() };
	vi.stubGlobal('window', { open: () => tab });

	await openBook('books/a b.pdf');
	await openBook('books/a b.pdf');
	expect(tab.location.replace).toHaveBeenLastCalledWith('https://files.test/a');
	expect(sign).toHaveBeenCalledTimes(1);
	await saveBooks(['books/a b.pdf']);
	expect(await countSaved(['books/a b.pdf', 'books/other.pdf'])).toBe(1);
	await openBook('books/a b.pdf');
	expect(tab.location.replace).toHaveBeenLastCalledWith('blob:book');
	expect(fetched).toHaveBeenCalledTimes(1);
	await forgetBooks();
	expect(await countSaved(['books/a b.pdf'])).toBe(0);
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});
