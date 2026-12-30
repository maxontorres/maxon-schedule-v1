import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { stableId, uuidV5 } from './ids.ts';

const dns = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
test('makes standard version 5 UUIDs', () => {
	expect(uuidV5(dns, 'www.example.com')).toBe('2ed6657d-e927-568b-95e1-2665a8aea6a2');
	// Every length around the hash's 64-byte blocks.
	for (let length = 0; length < 200; length++) {
		const name = 'é'.repeat(length), hash = createHash('sha1').update(Buffer.from(dns.replaceAll('-', ''), 'hex')).update(name).digest('hex');
		const id = uuidV5(dns, name).replaceAll('-', '');
		expect(id.slice(0, 12) + id.slice(13, 16) + id.slice(18)).toBe(hash.slice(0, 12) + hash.slice(13, 16) + hash.slice(18, 32));
	}
});
test('ids depend on the user and on where the key is split', () => {
	expect(stableId('a', 'log', 'b')).toBe(stableId('a', 'log', 'b'));
	expect(stableId('a', 'log', 'b')).not.toBe(stableId('b', 'log', 'b'));
	expect(stableId('a', 'lo', 'gb')).not.toBe(stableId('a', 'log', 'b'));
});
