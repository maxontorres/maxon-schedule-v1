// Helpers for scripts that run against the local stack only. Keys are read at run time and never written anywhere.
import { execSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const status = execSync('supabase status -o env', { cwd: fileURLToPath(new URL('../..', import.meta.url)), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const env = Object.fromEntries([...status.matchAll(/^(\w+)="?([^"\r\n]*)"?/gm)].map((match) => [match[1], match[2]]));
export const url = env.API_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) throw new Error('Local stack only.');
const options = { auth: { persistSession: false, autoRefreshToken: false } };
export const client = (key = env.PUBLISHABLE_KEY) => createClient(url, key, options);
export const admin = client(env.SECRET_KEY);

export async function freshUser(email, password) {
	const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
	if (error) throw error;
	const old = data.users.find((user) => user.email === email);
	if (old) await admin.auth.admin.deleteUser(old.id);
	const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
	if (made.error) throw made.error;
	return { id: made.data.user.id, db: await login(email, password) };
}
export async function login(email, password) {
	const db = client();
	const { error } = await db.auth.signInWithPassword({ email, password });
	if (error) throw error;
	return db;
}
export function totp(secret, at = Date.now()) {
	const bits = [...secret.replace(/=+$/, '')].map((letter) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(letter).toString(2).padStart(5, '0')).join('');
	const key = Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
	const counter = Buffer.alloc(8);
	counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
	const hash = createHmac('sha1', key).update(counter).digest(), offset = hash[19] & 15;
	return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
