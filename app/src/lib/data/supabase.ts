import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from '$app/env/public';

export const sessionKey = 'agenda-session'; // where the login is kept in localStorage
export const supabase = createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
	auth: { storageKey: sessionKey, detectSessionInUrl: false }
});
// Checked with a client of its own, so the current login and its second factor stay as they are.
export async function passwordMatches(email: string, password: string): Promise<boolean> {
	const checker = createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
		auth: { storageKey: 'agenda-password-check', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
	});
	const { error } = await checker.auth.signInWithPassword({ email, password });
	if (error && error.code !== 'invalid_credentials') throw new Error(error.status === 429 ? 'Too many tries. Wait a minute and try again.' : "Can't reach the server. Check your connection and try again.");
	if (!error) await checker.auth.signOut({ scope: 'local' }).catch(() => {});
	return !error;
}
