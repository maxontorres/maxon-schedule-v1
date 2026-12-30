import { expect, test } from 'vitest';
import { bookPath } from './books.ts';

test('book paths start at the books folder', () => {
	const path = (webkitRelativePath: string) => bookPath({ webkitRelativePath, name: webkitRelativePath.split('/').at(-1) } as File);
	expect(path('books/a book.pdf')).toBe('books/a book.pdf');
	expect(path('agenda/v1/books/audio/cd 1/1.mp3')).toBe('books/audio/cd 1/1.mp3');
	for (const skipped of ['other/a.pdf', 'books/.DS_Store', 'books/Thumbs.db', 'a.pdf']) expect(path(skipped)).toBeNull();
});
