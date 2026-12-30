// @vitest-environment jsdom
import { flushSync, mount, tick, unmount, type Component } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyTables } from '#lib/data/tables.ts';
import type { Op } from '#lib/types.ts';

const mocks = vi.hoisted(() => ({
	store: { ready: true, empty: false, tables: {} as never, sync: { state: 'synced' }, routine: null, commit: vi.fn() },
	goto: vi.fn(async () => {}), guard: { run: (_: unknown) => {} }, page: { params: {} as Record<string, string>, url: new URL('http://x/') }
}));
vi.mock('#lib/data/store.svelte.ts', () => ({ store: mocks.store }));
vi.mock('#lib/data/actions.ts', () => ({ newId: () => crypto.randomUUID(), exerciseFor: (name: string) => ({ id: `ex-${name}`, ops: [] }) }));
vi.mock('$app/navigation', () => ({ goto: mocks.goto, beforeNavigate: (run: (_: unknown) => void) => { mocks.guard.run = run; } }));
vi.mock('$app/state', () => ({ page: mocks.page }));

const user_id = 'u';
const activity = (id: string, extra = {}) => ({
	user_id, id, section_id: 's', place_id: 'pl', slug: `activity-${id}`, title: id, start_time: '09:00:00', end_time: '10:00:00', days: [1, 3], icon: 'free', color: 'amber' as const,
	note: null, time_label: null, optional: false, show_end: false, training: false, class_days_only: false, now_only: false, position: 0, ...extra
});
let app: Record<string, unknown> | undefined;
beforeEach(() => {
	vi.clearAllMocks();
	mocks.store.tables = {
		...emptyTables(), sections: [{ user_id, id: 's', slug: 'phase-1', title: 'Day', position: 0 }], places: [{ user_id, id: 'pl', slug: 'hall', name: 'Hall' }],
		activities: [activity('gym', { icon: 'dumbbell' }), activity('teach', { icon: 'book', position: 1 })],
		holidays: [{ user_id, date: '2030-01-01', name: 'New Year' }], maid_days: [{ user_id, date: '2020-01-01' }],
		classes: [{ user_id, id: 'c', activity_id: 'teach', book_id: null, name: 'Test class', room: null, days: [1], start_date: '2030-01-07', final_exam_date: null, position: 0 }],
		students: [{ user_id, id: 'st', class_id: 'c', name: 'Test One', position: 0 }],
		exercises: [{ user_id, id: 'e', name: 'Test Curl' }],
		workout_plans: [{ user_id, id: 'p', activity_id: 'gym', title: 'Block', start_date: '2030-01-07', end_date: null, notes: [] }],
		plan_workouts: [{ user_id, id: 'w', plan_id: 'p', weekday: 1, name: 'Arms', icon: 'flex', warmup: null, duration: null, priority: null, optional: false }],
		plan_exercises: [{ user_id, id: 'x', workout_id: 'w', exercise_id: 'e', position: 0, load: '10 kg', change: null, sets: '3 × 8', rest: null, transition: null, tip: null }]
	} as never;
});
afterEach(() => { if (app) void unmount(app); app = undefined; document.body.innerHTML = ''; });

const pages = import.meta.glob<{ default: Component }>('../../../routes/edit/**/+page.svelte', { eager: true });
async function open(path: string, params: Record<string, string> = {}, query = '') {
	mocks.page.params = params;
	mocks.page.url = new URL(`http://x/${query}`);
	app = mount(pages[`../../../routes/edit/${path}+page.svelte`].default, { target: document.body, props: {} });
	flushSync();
	await tick();
}
const button = (text: string) => [...document.querySelectorAll<HTMLElement>('button')].find((item) => item.textContent!.trim().startsWith(text) || item.ariaLabel === text)!;
const field = (label: string) => [...document.querySelectorAll('label')].find((item) => item.textContent!.trim().startsWith(label))!.querySelector<HTMLInputElement>('input, select, textarea')!;
const fill = (input: HTMLInputElement, value: string) => { input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); flushSync(); };
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const save = async () => { button('Save').click(); await settle(); flushSync(); };
const alerts = () => [...document.querySelectorAll('[role="alert"]')].map((item) => item.textContent!.trim()).join(' ');
const commits = () => mocks.store.commit.mock.calls.map(([ops]) => (ops as Op[]).map((op) => `${op.kind} ${op.table}`));

it('shows every list', async () => {
	for (const [path, text] of [['', 'Activities'], ['activities/', 'Add to Day'], ['classes/', 'final exam: Pending'], ['workouts/', 'Copy to a new plan']]) {
		await open(path);
		expect(document.body.textContent).toContain(text);
		await unmount(app!);
		app = undefined;
		document.body.innerHTML = '';
	}
});
it('copies a plan to the next Monday, refuses clashes and other days, then saves once', async () => {
	await open('workouts/[id]/', { id: 'new' }, '?from=p');
	const start = field('Starts on Monday');
	expect(start.value).toBe('2030-01-14');
	fill(start, '2030-01-15');
	await save();
	expect(alerts()).toBe('Start the plan on a Monday.');
	fill(start, '2030-01-07');
	await save();
	expect(alerts()).toContain('overlap the plan "Block"');
	expect(mocks.store.commit).not.toHaveBeenCalled();
	fill(start, '2030-01-21');
	await save();
	expect(commits()).toEqual([['upsert workout_plans', 'upsert plan_workouts', 'upsert plan_exercises']]);
	expect(mocks.goto).toHaveBeenCalledWith('/edit/workouts');
});
it('opens a closed day that holds the empty field', async () => {
	await open('workouts/[id]/', { id: 'p' });
	fill(field('Workout name'), '');
	expect(document.querySelector('details')!.open).toBe(false);
	await save();
	expect(document.querySelector('details')!.open).toBe(true);
	expect(mocks.store.commit).not.toHaveBeenCalled();
});
it('adds a class with only a name and a start date', async () => {
	await open('classes/[id]/', { id: 'new' }, '?activity=teach');
	fill(field('Name'), 'New term');
	fill(field('Start date'), '2030-03-04');
	await save();
	expect((mocks.store.commit.mock.calls[0][0] as Op[])[0].rows[0]).toMatchObject({ name: 'New term', days: [1, 3], final_exam_date: null, position: 1 });
});
it('names what a deleted class takes with it, and asks first', async () => {
	await open('classes/[id]/', { id: 'c' });
	button('Delete Test class').click();
	await settle();
	expect(document.body.textContent).toContain('This also deletes 1 student: Test One.');
	expect(document.activeElement).toBe(button('Keep it'));
	expect(mocks.store.commit).not.toHaveBeenCalled();
	[...document.querySelectorAll('button')].find((item) => item.textContent === 'Delete')!.click();
	await settle();
	expect(commits()).toEqual([['delete students', 'delete classes']]);
});
it('warns inline before leaving with unsaved edits, and keeps the draft', async () => {
	await open('activities/[id]/', { id: 'gym' });
	const cancel = vi.fn(), leave = () => mocks.guard.run({ type: 'link', to: { url: new URL('http://x/edit') }, cancel });
	leave();
	expect(cancel).not.toHaveBeenCalled();
	fill(field('Title'), 'Gym time');
	leave();
	flushSync();
	expect(cancel).toHaveBeenCalledOnce();
	expect(alerts()).toContain('You have unsaved changes.');
	button('Keep editing').click();
	flushSync();
	expect(alerts()).toBe('');
	expect(field('Title').value).toBe('Gym time');
	leave();
	flushSync();
	button('Leave without saving').click();
	expect(mocks.goto).toHaveBeenCalledOnce();
});
it('saves dates and stays on the page', async () => {
	await open('dates/');
	button('Add a maid day').click();
	await settle();
	fill(document.activeElement as HTMLInputElement, '2030-01-09');
	await save();
	expect(commits()).toEqual([['upsert maid_days']]);
	expect(document.querySelector('[role="status"]:not([hidden])')!.textContent).toBe('Saved.');
	expect(mocks.goto).not.toHaveBeenCalled();
});
it('says which activities lose a removed place', async () => {
	await open('places/');
	button('Remove Hall').click();
	flushSync();
	expect(document.body.textContent).toContain('Saving removes Hall from 2 activities.');
	await save();
	expect(commits()).toEqual([['upsert activities', 'delete places']]);
});
