// @vitest-environment jsdom
import { drinkDays, lastDrink } from '#lib/domain/alcohol.ts';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Activity, Op, Tables } from '#lib/types.ts';

const server = vi.hoisted(() => ({ tables: {} as Record<string, unknown[]>, sent: [] as unknown[], send: null as null | ((op: unknown) => unknown), fetch: null as null | (() => unknown), who: 'ok' }));
vi.mock('./auth.svelte.ts', () => ({ auth: { user: { id: 'u1' }, needsCode: false, confirm: async () => server.who } }));
vi.mock('./remote.ts', async () => {
	class SyncError extends Error { constructor(message: string, public retry: boolean) { super(message); } }
	const { applyOps } = await import('./tables.ts');
	return {
		SyncError,
		fetchTables: async () => { const now = structuredClone(server.tables); await server.fetch?.(); return now; },
		sendOp: async (op: Op) => {
			await server.send?.(op);
			server.sent.push(op);
			server.tables = applyOps(server.tables as unknown as Tables, [structuredClone(op)]) as unknown as Record<string, unknown[]>;
			return true;
		}
	};
});
const { SyncError } = await import('./remote.ts');
const { emptyTables } = await import('./tables.ts');
let store: typeof import('./store.svelte.ts').store, actions: typeof import('./actions.ts');
const queue = () => JSON.parse(localStorage.getItem('agenda-queue-u1') ?? '[]');
const settle = () => vi.waitFor(() => { if (store.sync.state === 'pending') throw new Error('still pending'); });
const offline = () => { throw new SyncError('', true); };
async function open() { // as after a page reload
	vi.resetModules();
	store = (await import('./store.svelte.ts')).store;
	actions = await import('./actions.ts');
}

beforeEach(async () => {
	if (store) store.clear();
	localStorage.clear();
	Object.assign(server, { tables: emptyTables(), sent: [], send: null, fetch: null, who: 'ok' });
	await open();
	await store.load();
});

test('loads, saves and sends in order', async () => {
	expect([store.ready, store.empty, store.sync.state]).toEqual([true, true, 'synced']);
	actions.setExerciseLog('2027-01-04', 'Press', { load: '10 kg', reps: '8', effort: 'easy' });
	expect(store.log['2027-01-04'].exercises).toEqual({ Press: { load: '10 kg', reps: '8', effort: 'easy' } });
	expect(queue()).toHaveLength(3);
	await settle();
	expect((server.sent as Op[]).map((op) => op.table)).toEqual(['exercises', 'workout_sessions', 'exercise_logs']);
	expect((server.tables.exercise_logs[0] as { user_id: string }).user_id).toBe('u1');
	expect(queue()).toEqual([]);
});
test('keeps unsent changes through a reload and sends them later', async () => {
	server.send = server.fetch = offline;
	actions.setDaily('2027-01-04', { food: true });
	await vi.waitFor(() => expect(store.sync).toMatchObject({ state: 'offline', pending: 1 }));
	await open();
	await store.load();
	expect([store.ready, store.sync.state, store.sync.pending]).toEqual([true, 'offline', 1]);
	expect(store.log['2027-01-04'].daily).toEqual({ food: true });
	server.send = server.fetch = null;
	window.dispatchEvent(new Event('online'));
	await vi.waitFor(() => expect(store.sync).toMatchObject({ state: 'synced', pending: 0 }));
	expect(server.tables.daily_checks).toHaveLength(1);
});
test('a fetch never undoes a change made while it runs, even one already sent', async () => {
	server.fetch = async () => {
		server.fetch = null;
		actions.setDaily('2027-01-04', { screens: true });
		await store.flush();
	};
	await store.load();
	expect(server.sent).toHaveLength(1);
	expect(store.log['2027-01-04'].daily).toEqual({ screens: true });
});
test('a refused change is shown, blocks later ones, and can be discarded', async () => {
	server.send = (op) => { if ((op as Op).table === 'daily_checks') throw new SyncError('bad weight', false); };
	actions.setDaily('2027-01-04', { weight: 999 });
	actions.setTarget('2027-01-04', 'Press', '20 kg');
	await vi.waitFor(() => expect(store.sync).toMatchObject({ state: 'error', pending: 3 }));
	expect(store.sync.message).toContain('daily check: bad weight');
	await store.discard();
	expect(store.sync).toMatchObject({ state: 'synced', pending: 0 });
	expect(store.log).toEqual({});
	expect(store.targets).toEqual({ '2027-01-04': { Press: '20 kg' } });
});
test('a login without its second factor never replaces the data or drops a change', async () => {
	actions.setDaily('2027-01-04', { food: true });
	await settle();
	server.who = 'code';
	server.tables = emptyTables() as unknown as Record<string, unknown[]>;
	await store.load();
	expect(store.log['2027-01-04']).toBeTruthy();
	server.send = () => { throw new SyncError('row-level security', false); };
	actions.setDaily('2027-01-05', { food: true });
	await vi.waitFor(() => expect(store.sync).toMatchObject({ state: 'offline', pending: 1 }));
});
test('keeps changes in memory when the device refuses to store them', async () => {
	server.send = offline;
	const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
	actions.setDaily('2027-01-04', { food: true });
	expect(store.sync.message).toContain('Keep the app open');
	await vi.waitFor(() => expect(store.sync.state).toBe('offline'));
	expect(store.sync.message).toContain('Keep the app open');
	server.send = null;
	await store.flush();
	expect(server.tables.daily_checks).toHaveLength(1);
	blocked.mockRestore();
});
test('clear removes only this user from the device', async () => {
	localStorage.setItem('agenda-theme', 'kingdom');
	localStorage.setItem('agenda-queue-u2', '[]');
	store.clear();
	expect(Object.keys(localStorage).sort()).toEqual(['agenda-queue-u2', 'agenda-theme']);
	expect(store.ready).toBe(false);
});

test('empty logs, sessions, targets and daily checks are removed', async () => {
	const { setExerciseLog, saveSession, setTarget, setDaily } = actions;
	saveSession('2027-01-04', ' Good ', { Press: { load: ' 10 kg ', reps: '' }, Fly: {}, Row: { note: 'x' } });
	expect(store.log['2027-01-04']).toEqual({ note: 'Good', exercises: { Press: { load: '10 kg' }, Row: { note: 'x' } } });
	expect(store.tables.exercises.map((row) => row.name).sort()).toEqual(['Press', 'Row']);
	saveSession('2027-01-04', '', { Press: { load: '12 kg' } });
	expect(store.log['2027-01-04']).toEqual({ exercises: { Press: { load: '12 kg' } } });
	setExerciseLog('2027-01-04', 'Press', null);
	expect([store.tables.workout_sessions, store.tables.exercise_logs]).toEqual([[], []]);
	saveSession('2027-01-04', '', {});
	setTarget('2027-01-04', 'Press', '5 kg');
	setTarget('2027-01-04', 'Press', null);
	expect(store.targets).toEqual({});
	setDaily('2027-01-04', { weight: 80.5, food: true });
	setDaily('2027-01-04', { weight: null });
	expect(store.log['2027-01-04'].daily).toEqual({ food: true });
	setDaily('2027-01-04', { food: false });
	expect(store.tables.daily_checks).toEqual([]);
	await settle();
	for (const name of ['workout_sessions', 'exercise_logs', 'load_targets', 'daily_checks']) expect(server.tables[name], name).toEqual([]);
});
test('a drink and the other daily checks do not erase each other', async () => {
	const { setDaily } = actions, day = '2027-01-04';
	setDaily(day, { alcohol: true });
	expect(store.log[day].daily).toEqual({ alcohol: true });
	setDaily(day, { weight: 80 });
	setDaily(day, { food: true });
	expect(store.log[day].daily).toEqual({ alcohol: true, weight: 80, food: true });
	setDaily(day, { alcohol: false });
	expect(store.log[day].daily).toEqual({ weight: 80, food: true });
	setDaily(day, { weight: null, food: false });
	expect(store.tables.daily_checks).toEqual([]);
});
test('the alcohol-free start keeps the time zone, and older rows without the columns still load', async () => {
	server.tables.profiles = [{ user_id: 'u1', timezone: 'Europe/Madrid', timezone_label: 'Madrid' }];
	server.tables.daily_checks = [{ user_id: 'u1', date: '2027-01-04', weight_kg: 80, food: false, screens: false }];
	await store.reload();
	expect(store.routine).not.toHaveProperty('alcoholFreeSince');
	expect(store.log['2027-01-04'].daily).toEqual({ weight: 80 });
	actions.setAlcoholFreeSince('2027-01-01');
	expect(store.routine).toMatchObject({ alcoholFreeSince: '2027-01-01', timezone: 'Europe/Madrid', timezoneLabel: 'Madrid' });
	actions.setAlcoholFreeSince(null);
	expect(store.routine).not.toHaveProperty('alcoholFreeSince');
	await settle();
	expect(server.tables.profiles).toEqual([{ user_id: 'u1', timezone: 'Europe/Madrid', timezone_label: 'Madrid', alcohol_free_since: null }]);
});
test('the last drink restarts the counter, can be corrected, and turns it off', async () => {
	server.tables.profiles = [{ user_id: 'u1', timezone: 'Europe/Madrid', timezone_label: 'Madrid' }];
	await store.reload();
	const state = () => [store.routine?.alcoholFreeSince, drinkDays(store.log), lastDrink(store.routine?.alcoholFreeSince, store.log)];
	expect(state()).toEqual([undefined, [], undefined]);
	actions.setLastDrink('2026-12-31');
	expect(state()).toEqual(['2027-01-01', [], '2026-12-31']);
	actions.setLastDrink('2027-01-05');
	actions.setLastDrink('2027-01-09');
	expect(state()).toEqual(['2027-01-01', ['2027-01-05', '2027-01-09'], '2027-01-09']);
	actions.setLastDrink('2027-01-07');
	expect(state()).toEqual(['2027-01-01', ['2027-01-05', '2027-01-07'], '2027-01-07']);
	actions.setLastDrink('2026-12-20');
	expect(state()).toEqual(['2026-12-21', [], '2026-12-20']);
	actions.setLastDrink(null);
	expect(state()[2]).toBeUndefined();
});
test('a renamed exercise is not overwritten by a new one with its old name', () => {
	actions.setTarget('2027-01-04', 'Press', '5 kg');
	const [press] = store.tables.exercises;
	store.commit([{ table: 'exercises', kind: 'upsert', rows: [{ id: press.id, name: 'Bench press' }] }]);
	actions.setTarget('2027-01-04', 'Press', '6 kg');
	expect(store.targets['2027-01-04']).toEqual({ 'Bench press': '5 kg', Press: '6 kg' });
});
test('rosters keep ids, drop missing rows and empty marks', () => {
	const activity = { uuid: 'a' } as Activity;
	actions.toggleTraining(activity, '2027-01-04');
	expect(store.tables.activity_completions).toHaveLength(1);
	actions.toggleTraining(activity, '2027-01-04');
	expect(store.tables.activity_completions).toEqual([]);
	const students = [{ id: 's1', name: 'Ann ' }, { id: 's2', name: 'Bob' }];
	actions.saveRoster('c', { students, assignments: [{ id: 'h', title: 'Quiz', date: '', marks: { s1: '1', s2: '2' } }] });
	expect(store.tables.students[0].name).toBe('Ann');
	expect(store.tables.assignments[0].date).toBeNull();
	actions.saveRoster('c', { students: [{ id: 's2', name: 'Bob' }, { id: 's3', name: 'Cy' }], assignments: [{ id: 'h', title: 'Quiz', marks: { s1: '1', s2: '' , s3: '3' } }] });
	expect(store.tables.students.map(({ id, position }) => [id, position])).toEqual([['s2', 0], ['s3', 1]]);
	expect(store.tables.marks.map(({ student_id, mark }) => [student_id, mark])).toEqual([['s3', '3']]);
});
