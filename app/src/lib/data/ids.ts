// Row ids worked out from the user and a natural key, so two devices that add the same thing offline
// (a session on one date, an exercise with one name) agree on its id. Standard UUID v5; synchronous,
// which crypto.subtle is not.
const namespace = '6f1d4a52-3f0b-4e0e-9a55-6d61786f6e31';

function sha1(bytes: Uint8Array): Uint8Array {
	const padded = new Uint8Array((((bytes.length + 8) >> 6) + 1) << 6);
	padded.set(bytes);
	padded[bytes.length] = 0x80;
	const view = new DataView(padded.buffer);
	view.setUint32(padded.length - 4, bytes.length * 8);
	const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
	const rotate = (value: number, by: number) => (value << by) | (value >>> (32 - by));
	const w = new Int32Array(80);
	for (let block = 0; block < padded.length; block += 64) {
		for (let i = 0; i < 80; i++) w[i] = i < 16 ? view.getInt32(block + i * 4) : rotate(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
		let [a, b, c, d, e] = h;
		for (let i = 0; i < 80; i++) {
			const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5a827999] : i < 40 ? [b ^ c ^ d, 0x6ed9eba1] : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6];
			[a, b, c, d, e] = [(rotate(a, 5) + f + e + k + w[i]) | 0, a, rotate(b, 30), c, d];
		}
		[a, b, c, d, e].forEach((value, i) => { h[i] = (h[i] + value) | 0; });
	}
	const out = new Uint8Array(20);
	h.forEach((value, i) => new DataView(out.buffer).setInt32(i * 4, value));
	return out;
}

export function uuidV5(space: string, name: string): string {
	const prefix = Uint8Array.from(space.replaceAll('-', '').match(/../g)!, (hex) => parseInt(hex, 16));
	const hash = sha1(new Uint8Array([...prefix, ...new TextEncoder().encode(name)])).slice(0, 16);
	hash[6] = (hash[6] & 0x0f) | 0x50;
	hash[8] = (hash[8] & 0x3f) | 0x80;
	return [...hash].map((byte) => byte.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}
export const stableId = (userId: string, ...key: (string | number)[]) => uuidV5(namespace, JSON.stringify([userId, ...key]));
