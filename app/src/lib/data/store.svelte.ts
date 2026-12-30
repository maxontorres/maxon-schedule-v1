import type { Log, Op, Routine, TableName, Tables, Targets } from '#lib/types.ts';
import { assembleLog, assembleRoutine, assembleTargets } from './assemble.ts';
import { auth } from './auth.svelte.ts';
import { fetchTables, sendOp, SyncError } from './remote.ts';
import { applyOps, emptyTables } from './tables.ts';

type Entry = { id: string; op: Op };
type SyncState = { state: 'synced' | 'pending' | 'offline' | 'error'; pending: number; message: string };
const tablesKey = (userId: string) => `agenda-tables-${userId}`;
const queueKey = (userId: string) => `agenda-queue-${userId}`;
const fetchTimeout = 25_000;
const refreshAfter = 60_000; // coming back to the app after this long fetches changes from other devices

const areas: Partial<Record<TableName, string>> = {
	profiles: 'settings', nutrition_content: 'nutrition', holidays: 'a holiday', maid_days: 'a maid day', places: 'a place', sections: 'a section',
	activities: 'an activity', activity_closures: 'a closed date', books: 'a book', classes: 'a class', class_lessons: 'a lesson', students: 'a student',
	assignments: 'a class activity', marks: 'a mark', exercises: 'an exercise', workout_plans: 'a workout plan', plan_workouts: 'a planned workout',
	plan_exercises: 'a planned exercise', workout_sessions: 'a workout log', exercise_logs: 'a workout log', load_targets: 'a target weight',
	daily_checks: 'a daily check', activity_completions: 'a finished class'
};

class Store {
	ready = $state(false);
	tables = $state.raw<Tables>(emptyTables());
	sync = $state<SyncState>({ state: 'synced', pending: 0, message: '' });
	empty = $derived(this.ready && !this.tables.sections.length);
	routine = $derived<Routine | null>(this.ready ? assembleRoutine(this.tables) : null);
	log = $derived<Log>(assembleLog(this.tables));
	targets = $derived<Targets>(assembleTargets(this.tables));

	#userId = '';
	#queue: Entry[] = [];
	#storageFailed = false;
	#flushing: Promise<void> | null = null;
	#loading: Promise<void> | null = null;
	#since: Entry[] | null = null; // changes made while a fetch is running
	#retryTimer: ReturnType<typeof setTimeout> | undefined;
	#attempt = 0;
	#fetchedAt = 0;

	constructor() {
		if (typeof window === 'undefined') return;
		window.addEventListener('online', () => this.#wake(true));
		document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.#wake(false); });
		// Another tab changed the queue: show its changes here too.
		window.addEventListener('storage', (event) => {
			if (!this.#userId || event.key !== queueKey(this.#userId)) return;
			const known = new Set(this.#queue.map((entry) => entry.id));
			this.#readQueue();
			const added = this.#queue.filter((entry) => !known.has(entry.id));
			this.#since?.push(...added);
			if (added.length) this.tables = applyOps(this.tables, added.map((entry) => entry.op));
			this.#report(this.#queue.length ? this.sync.state === 'synced' ? 'pending' : this.sync.state : 'synced', this.#queue.length ? this.sync.message : '');
		});
	}

	#wake(always: boolean) {
		if (!this.#userId || auth.user?.id !== this.#userId) return;
		if (always || this.sync.state === 'offline' || Date.now() - this.#fetchedAt > refreshAfter) void this.load();
		else if (this.#queue.length && this.sync.state !== 'error') void this.flush();
	}
	#report(state: SyncState['state'], message = '') {
		this.sync = { state, pending: this.#queue.length, message };
	}

	// ---- This device's copy. The queue in localStorage is shared by all tabs, so it is read again before each change. ----
	#readQueue() {
		if (this.#storageFailed) return;
		try { this.#queue = JSON.parse(localStorage.getItem(queueKey(this.#userId)) ?? '[]'); } catch { /* keep the one in memory */ }
	}
	#changeQueue(change: (queue: Entry[]) => Entry[]) {
		this.#readQueue();
		this.#queue = change(this.#queue);
		const write = () => localStorage.setItem(queueKey(this.#userId), JSON.stringify(this.#queue));
		try { write(); this.#storageFailed = false; } catch {
			// Out of space: unsent changes matter more than the cached copy.
			try { localStorage.removeItem(tablesKey(this.#userId)); write(); this.#storageFailed = false; } catch { this.#storageFailed = true; }
		}
	}
	#saveTables() {
		try { localStorage.setItem(tablesKey(this.#userId), JSON.stringify(this.tables)); } catch { /* the next start fetches everything again */ }
	}
	#open(userId: string) {
		clearTimeout(this.#retryTimer);
		this.#userId = userId;
		this.#queue = [];
		this.#storageFailed = false;
		this.#since = null;
		this.#attempt = this.#fetchedAt = 0;
		this.#readQueue();
		let saved: Tables | null = null;
		try { saved = JSON.parse(localStorage.getItem(tablesKey(userId)) ?? 'null'); } catch { /* fetched below */ }
		this.tables = applyOps({ ...emptyTables(), ...saved }, this.#queue.map((entry) => entry.op));
		this.ready = !!saved;
		this.#report(this.#queue.length ? 'pending' : 'synced');
	}

	// ---- Public ----
	commit(ops: Op[]): void {
		if (!this.#userId) throw new Error('Sign in first.');
		const userId = this.#userId;
		// A plain copy: later edits to a form's own objects must not change what was saved.
		const entries = ($state.snapshot(ops) as Op[]).filter((op) => op.rows.length).map((op): Entry => ({
			id: crypto.randomUUID(),
			op: { ...op, rows: (op.rows as object[]).map((row) => ({ ...row, user_id: userId })) } as Op
		}));
		if (!entries.length) return;
		this.tables = applyOps(this.tables, entries.map((entry) => entry.op));
		this.#since?.push(...entries);
		this.#changeQueue((queue) => [...queue, ...entries]);
		this.#saveTables();
		if (this.#storageFailed) this.#report('error', "This device couldn't save the change. Keep the app open until it has synced.");
		else this.#report(this.sync.state === 'offline' || this.sync.state === 'error' ? this.sync.state : 'pending', this.sync.message);
		if (this.sync.state !== 'offline' || navigator.onLine !== false) void this.flush();
	}

	// Sends the queue in order. Also the "try again" action.
	flush(): Promise<void> {
		if (!this.#userId) return Promise.resolve();
		return (this.#flushing ??= this.#flushQueue(this.#userId).finally(() => {
			this.#flushing = null;
			// A change can arrive just as the last run ends.
			if (this.#queue.length && this.sync.state === 'pending') void this.flush();
		}));
	}
	async #flushQueue(userId: string) {
		clearTimeout(this.#retryTimer);
		const send = async () => {
			while (this.#userId === userId) {
				this.#readQueue();
				const entry = this.#queue[0];
				if (!entry) break;
				if (navigator.onLine === false) return this.#failed(new SyncError('', true), entry);
				try {
					// Without its second factor a login deletes nothing and gets no error, so make sure before dropping the change.
					if (!(await sendOp(entry.op)) && (await auth.confirm()) !== 'ok') throw new SyncError('', true);
				} catch (error) {
					if (this.#userId !== userId) return;
					// The same reason can be behind a refused write.
					const failure = error instanceof SyncError ? error : new SyncError(String(error), true);
					if (!failure.retry && (await auth.confirm()) !== 'ok') failure.retry = true;
					return this.#failed(failure, entry);
				}
				if (this.#userId !== userId) return;
				this.#changeQueue((queue) => queue.filter(({ id }) => id !== entry.id));
				this.#attempt = 0;
				this.#report(this.#queue.length ? 'pending' : 'synced');
			}
			if (this.#userId === userId && this.sync.state === 'pending') this.#report('synced');
		};
		// One tab at a time.
		await (navigator.locks ? navigator.locks.request(queueKey(userId), send) : send());
	}
	#failed(error: SyncError, entry?: Entry) {
		if (!error.retry && entry) {
			this.#report('error', `The server refused ${entry.op.kind === 'delete' ? 'removing' : 'saving'} ${areas[entry.op.table]}: ${error.message}`);
			return;
		}
		this.#report('offline', this.#storageFailed && this.#queue.length ? "This device couldn't save your changes. Keep the app open until they have synced."
			: navigator.onLine === false ? "You're offline." : "Can't reach the server.");
		clearTimeout(this.#retryTimer);
		this.#retryTimer = setTimeout(() => void this.load(), Math.min(60_000, 2_000 * 2 ** this.#attempt++));
	}

	// Gives up on the change the server refused, then shows what the server has.
	async discard(): Promise<void> {
		if (this.sync.state !== 'error') return;
		this.#changeQueue((queue) => queue.slice(1));
		this.#report('pending');
		await this.load();
	}

	load(): Promise<void> {
		const userId = auth.user?.id;
		if (!userId || auth.needsCode) return Promise.resolve();
		if (userId !== this.#userId) { this.#open(userId); this.#loading = null; }
		if (this.#loading) return this.#loading;
		const loading = this.#fetch(userId).finally(() => { if (this.#loading === loading) this.#loading = null; });
		return (this.#loading = loading);
	}
	// Fetches again after a change made outside the queue, such as a restored backup.
	async reload(): Promise<void> {
		await this.#loading;
		await this.load();
	}
	async #fetch(userId: string) {
		await this.flush();
		// An offline device is not worth a wait; a refused change does not stop reading.
		if (this.#userId !== userId || this.sync.state === 'offline' && navigator.onLine === false) return;
		if (navigator.onLine === false) return this.#failed(new SyncError('', true));
		this.#readQueue();
		const since: Entry[] = (this.#since = [...this.#queue]);
		try {
			// Renewing an old login can take the client half a minute to give up on.
			const tooLong = new Promise<never>((_, reject) => setTimeout(() => reject(new SyncError('', true)), fetchTimeout));
			const [fetched, who] = await Promise.race([Promise.all([fetchTables(), auth.confirm()]), tooLong]);
			if (this.#userId !== userId || this.#since !== since) return;
			if (who === 'code') return; // the layout now asks for the code
			if (who === 'unknown') throw new SyncError('', true);
			// Changes made since the fetch began are newer than what it read, even if they were sent meanwhile.
			const merged = applyOps(fetched, since.map((entry) => entry.op));
			if (!this.ready || JSON.stringify(merged) !== JSON.stringify(this.tables)) this.tables = merged;
			this.ready = true;
			this.#saveTables();
			this.#fetchedAt = Date.now();
			this.#attempt = 0;
			if (this.sync.state !== 'error') this.#report(this.#queue.length ? 'pending' : 'synced');
		} catch (error) {
			if (this.#userId !== userId) return;
			if (error instanceof SyncError && !error.retry) this.#report('error', `The server refused to send your data: ${error.message}`);
			else this.#failed(new SyncError('', true));
		} finally {
			if (this.#since === since) this.#since = null;
		}
	}

	// Removes this user's copy from the device.
	clear() {
		clearTimeout(this.#retryTimer);
		if (this.#userId) for (const key of [tablesKey(this.#userId), queueKey(this.#userId)]) try { localStorage.removeItem(key); } catch { /* nothing was saved */ }
		this.#userId = '';
		this.#queue = [];
		this.#since = null;
		this.ready = false;
		this.tables = emptyTables();
		this.sync = { state: 'synced', pending: 0, message: '' };
	}
}
export const store = new Store();
