import type { AuthError, Session, User } from '@supabase/supabase-js';
import { passwordMatches, sessionKey, supabase } from './supabase.ts';

// The login saved on this device, read directly: asking the client waits for a token refresh, which hangs offline.
function savedSession(): Session | null {
	try { return JSON.parse(globalThis.localStorage?.getItem(sessionKey) ?? 'null'); } catch { return null; }
}
function levelOf(token: string | undefined): string {
	try { return JSON.parse(atob(token!.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'))).aal ?? 'aal1'; } catch { return 'aal1'; }
}
const verifiedTotp = (user: User | null) => user?.factors?.find((factor) => factor.factor_type === 'totp' && factor.status === 'verified');

export function plainAuthError(error: AuthError | Error): string {
	const { code, status, message } = error as AuthError;
	if (code === 'invalid_credentials') return 'Wrong email or password.';
	if (code === 'mfa_verification_failed' || code === 'mfa_challenge_expired') return 'That code is wrong or has expired. Try the newest one.';
	if (code === 'same_password') return 'That is already your password. Choose a different one.';
	if (code === 'email_exists') return 'Another account already uses that email.';
	if (code === 'email_address_invalid') return "That email address can't be used.";
	if (code === 'email_address_not_authorized') return "The server isn't allowed to send email to that address.";
	if (status === 429) return 'Too many tries. Wait a minute and try again.';
	if (!status || status >= 500) return "Can't reach the server. Check your connection and try again.";
	return message;
}

class Auth {
	user = $state.raw<User | null>(null);
	ready = $state(false);
	#level = $state('aal1');
	#pendingFactor = '';
	hasTotp = $derived(!!verifiedTotp(this.user));
	needsCode = $derived(!!this.user && this.hasTotp && this.#level !== 'aal2');

	constructor() {
		this.#use(savedSession());
		this.ready = true;
		supabase.auth.onAuthStateChange((event, session) => {
			// Offline, the client can report no session while the saved one is still good for later.
			if (session || event === 'SIGNED_OUT') this.#use(session);
		});
	}
	#use(session: Session | null) {
		this.user = session?.user ?? null;
		this.#level = levelOf(session?.access_token);
	}
	// Asks the server who this is. Row-level security hides rows from a login without its second factor
	// instead of failing, so callers check this before trusting an empty answer.
	async confirm(): Promise<'ok' | 'code' | 'unknown'> {
		const { data, error } = await supabase.auth.getUser();
		if (error || !data.user) return 'unknown';
		if (this.user?.id === data.user.id) this.user = data.user;
		return verifiedTotp(data.user) && levelOf(savedSession()?.access_token) !== 'aal2' ? 'code' : 'ok';
	}
	async signIn(email: string, password: string) {
		const { data, error } = await supabase.auth.signInWithPassword({ email, password });
		if (error) throw new Error(plainAuthError(error));
		this.#use(data.session);
	}
	// The server emails a link, and the old address stays until it is opened. Returns false if it changed at once.
	async changeEmail(email: string): Promise<boolean> {
		const { data, error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: location.origin });
		if (error) throw new Error(plainAuthError(error));
		this.user = data.user;
		return !!data.user.new_email;
	}
	async changePassword(current: string, password: string) {
		if (!(await passwordMatches(this.user?.email ?? '', current))) throw new Error('Your current password is wrong.');
		const { error } = await supabase.auth.updateUser({ password, current_password: current });
		if (error) throw new Error(plainAuthError(error));
	}
	async #check(factorId: string, code: string) {
		const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, '') });
		if (error) throw new Error(plainAuthError(error));
		this.#level = levelOf(savedSession()?.access_token);
		await this.confirm();
	}
	async verifyCode(code: string) {
		const factor = verifiedTotp(this.user);
		if (!factor) throw new Error('Sign in again.');
		await this.#check(factor.id, code);
	}
	// Signs out this device only. Works offline too.
	async signOut() {
		await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
		try { localStorage.removeItem(sessionKey); } catch { /* storage is blocked, so nothing was saved */ }
		this.#use(null);
	}
	async enrollTotp(): Promise<{ qr: string; secret: string }> {
		const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
		if (listError) throw new Error(plainAuthError(listError));
		// Leftovers of a setup that was never finished.
		for (const factor of factors.all) if (factor.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: factor.id });
		const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'Maxon Agenda', friendlyName: 'Authenticator app' });
		if (error) throw new Error(plainAuthError(error));
		this.#pendingFactor = data.id;
		const svg = data.totp.qr_code.replace(/^data:image\/svg\+xml;utf-8,/, '');
		return { qr: `data:image/svg+xml,${encodeURIComponent(svg)}`, secret: data.totp.secret };
	}
	async confirmTotp(code: string) {
		await this.#check(this.#pendingFactor, code);
	}
	async removeTotp() {
		const factor = verifiedTotp(this.user);
		if (!factor) return;
		const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
		if (error) throw new Error(plainAuthError(error));
		await supabase.auth.refreshSession();
		await this.confirm();
	}
}
export const auth = new Auth();
