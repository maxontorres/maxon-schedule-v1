// @vitest-environment jsdom
import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { failing, refresh, store } from './fixture.svelte.ts';

const goto = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('$app/navigation', () => ({ goto, afterNavigate: () => {}, onNavigate: () => {} }));
vi.mock('#lib/data/store.svelte.ts', () => import('./fixture.svelte.ts'));
vi.mock('#lib/data/actions.ts', () => import('./fixture.svelte.ts'));
const native = vi.hoisted(() => ({ value: false }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native.value } }));

import WeekTextDialog from '#lib/components/WeekTextDialog.svelte';
import { clock, openWeekText, weekText } from '#lib/ui.svelte.ts';
import Page from './[date]/+page.svelte';
import { drafts } from './drafts.svelte.ts';
import { load } from './[date]/+page.ts';

let app: ReturnType<typeof mount> | undefined;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const label = (text: string) => $<HTMLButtonElement & HTMLInputElement>(`[aria-label="${text}"]`);
const button = (text: string) => [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === text)!;
const click = (target: HTMLElement) => { target.focus(); target.click(); flushSync(); };
const type = (box: HTMLInputElement, value: string) => { box.value = value; box.dispatchEvent(new Event('input', { bubbles: true })); flushSync(); };
function open(date: string) {
	if (app) void unmount(app);
	app = mount(Page, { target: document.body, props: { params: { date }, data: {} } as never });
	flushSync();
}

beforeEach(() => {
	HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
	HTMLDialogElement.prototype.close ??= function () { this.open = false; };
	vi.useFakeTimers({ toFake: ['Date'], now: new Date('2030-01-14T12:00:00Z') });
	clock.tick();
	store.log = {}; store.targets = {}; failing.value = false; native.value = false;
	for (const key of Object.keys(drafts)) delete drafts[key];
	goto.mockClear();
});
afterEach(() => { if (app) void unmount(app); app = undefined; document.body.innerHTML = ''; vi.useRealTimers(); });

test('shows the session, its totals and one button per training day', () => {
	open('2030-01-14');
	expect($('#workout-title').textContent).toBe('Monday workout');
	expect($('#workout-total').textContent).toBe('2 exercises · 5 working sets');
	expect($('#workout-muscle img').getAttribute('src')).toBe('/icons/muscles-arms.png');
	expect($('#workout-notes').textContent).toContain('Warm-up: 5 minutes');
	expect([...document.querySelectorAll('#workout-head th')].map((cell) => cell.textContent)).toEqual(['#', 'Image', 'Exercise', 'Load', 'Sets × reps', 'How was it?']);
	expect([...document.querySelectorAll('#workout-days button')].map((item) => item.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
	click($('#workout-days button[value="wednesday"]'));
	expect(goto).toHaveBeenCalledWith('/workout/2030-01-16', { replace: true, reset: false });
});

test('marking saves the target, toggles and keeps focus', () => {
	open('2030-01-14');
	click(label('Hammer Curl: Easy'));
	expect(store.log['2030-01-14'].exercises).toEqual({ 'Hammer Curl': { load: '10 kg/hand', reps: '3 × 8', effort: 'easy' } });
	expect(document.activeElement).toBe(label('Hammer Curl: Easy'));
	expect($('.effort-next').textContent).toBe('Next time: time to increase. Try 12 kg/hand.');
	expect($('#workout-log-status').textContent).toBe('1 of 2 exercises done. Saved. 1 session logged in total.');
	click(label('Hammer Curl: done'));
	expect(store.log['2030-01-14'].exercises).toEqual({});
	failing.value = true;
	click(label('Test Carry: done'));
	expect($('.effort-error').textContent).toContain('Could not save');
});

test('time to increase takes a step or a custom weight', () => {
	store.log = { '2030-01-07': { exercises: { 'Hammer Curl': { load: '10 kg/hand', reps: '3 × 8', effort: 'easy' } } } };
	open('2030-01-14');
	expect($('.increase p').textContent).toBe('Last time: 10 kg/hand (Easy). Try 12 kg/hand.');
	click(label('Hammer Curl: 12 kg/hand, suggested'));
	expect(store.targets['2030-01-14']).toEqual({ 'Hammer Curl': '12 kg/hand' });
	expect($('td.load .change').textContent).toBe('+2 kg');
	type(label('Hammer Curl: other weight'), '12,5');
	refresh(); flushSync();
	expect(label('Hammer Curl: other weight').value).toBe('12,5');
	click(label('Hammer Curl: set other weight'));
	expect(store.targets['2030-01-14']).toEqual({ 'Hammer Curl': '12.5 kg/hand' });
	expect(label('Hammer Curl: other weight').value).toBe('12.5');
	type(label('Hammer Curl: other weight'), 'heavy');
	click(label('Hammer Curl: set other weight'));
	expect($('.increase .effort-error').textContent).toBe('Enter a weight, for example 12.5.');
	click(label('Hammer Curl: done'));
	expect(store.log['2030-01-14'].exercises?.['Hammer Curl'].load).toBe('12.5 kg/hand');
});

test('a draft survives a sync, a tap, another day and leaving the page', async () => {
	open('2030-01-14');
	click(button('Log this session'));
	type(label('Hammer Curl: Done: load'), '9 kg/hand');
	type(label('Session note'), 'Tired');
	await tick();
	refresh(); flushSync();
	click($('.exercise-preview'));
	expect($<HTMLDialogElement>('#exercise-dialog').open).toBe(true);
	expect(label('Hammer Curl: Done: load').value).toBe('9 kg/hand');
	open('2030-01-16');
	expect(document.querySelector('td.log-load')).toBeNull();
	open('2030-01-14');
	expect(label('Hammer Curl: Done: load').value).toBe('9 kg/hand');
	failing.value = true;
	click(button('Save log'));
	expect($('#workout-log-status').classList.contains('is-error')).toBe(true);
	expect(label('Session note').value).toBe('Tired');
	failing.value = false;
	click(button('Save log'));
	await tick(); flushSync();
	expect(store.log['2030-01-14']).toEqual({ note: 'Tired', exercises: { 'Hammer Curl': { load: '9 kg/hand', reps: '3 × 8' }, 'Test Carry': { reps: '2 × 20' } } });
	expect($('#workout-log-status').textContent).toBe('Saved.');
	await vi.waitFor(() => expect(document.activeElement).toBe(button('Edit log')));
	click(button('Edit log'));
	click(button('Cancel'));
	await tick();
	expect(button('Edit log')).toBeTruthy();
});

test('saving keeps ratings and entries that are not in the plan, and empty fields remove the log', async () => {
	store.log = { '2030-01-14': { exercises: { 'Hammer Curl': { load: '10 kg/hand', effort: 'moderate' }, 'Old Move': { reps: '10' } } } };
	open('2030-01-14');
	click(button('Edit log'));
	click(button('Save log'));
	expect(store.log['2030-01-14'].exercises).toEqual({ 'Old Move': { reps: '10' }, 'Hammer Curl': { load: '10 kg/hand', effort: 'moderate' } });
	store.log = {}; flushSync();
	click(button('Log this session'));
	document.querySelectorAll<HTMLInputElement>('#workout-exercises input').forEach((box) => type(box, ''));
	await tick();
	click(button('Save log'));
	expect($('#workout-log-status').textContent).toBe("Every field was empty, so this session's log was removed.");
});

test('future sessions are switched off, and bad dates go home', () => {
	open('2030-01-16');
	expect(label('Test Squat: done').disabled).toBe(true);
	expect(button('Log this session').disabled).toBe(true);
	expect($('#workout-log-status').textContent).toBe('This session is on Jan 16, 2030. You can log it on the day. 0 sessions logged in total.');
	expect(() => load({ params: { date: '2030-02-31' } } as never)).toThrow(expect.objectContaining({ location: '/' }));
	expect(() => load({ params: { date: '2030-02-28' } } as never)).not.toThrow();
});

test('week text follows the week, copies, and shares or copies inside the Android app', async () => {
	native.value = true;
	const writeText = vi.fn(async () => {});
	vi.stubGlobal('navigator', { clipboard: { writeText } });
	app = mount(WeekTextDialog, { target: document.body });
	openWeekText({ iso: '2030-01-14', trainingOnly: true });
	flushSync();
	const output = $<HTMLTextAreaElement>('#week-text-output');
	expect(output.value).toContain('TRAINING · WEEK OF');
	click($('#week-text-download'));
	await vi.waitFor(() => { flushSync(); expect($('#week-text-status').textContent).toContain('Copied. The app cannot save files'); });
	const share = vi.fn(async () => {});
	vi.stubGlobal('navigator', { clipboard: { writeText }, share });
	click($('#week-text-download'));
	await vi.waitFor(() => { flushSync(); expect($('#week-text-status').textContent).toBe('Shared.'); });
	click($('#week-text-next'));
	expect($('#week-text-status').textContent).toBe('');
	expect($('#week-text-range').textContent).toBe('Jan 21, 2030 – Jan 27, 2030');
	click($('#week-text-report'));
	expect($('#week-text-title').textContent).toBe('Fitness report');
	expect(output.value).toContain('FITNESS REPORT');
	vi.stubGlobal('navigator', { clipboard: { writeText: async () => { throw new Error('denied'); } } });
	click($('#week-text-copy'));
	await vi.waitFor(() => { flushSync(); expect($('#week-text-status').textContent).toContain('Text selected'); });
	weekText.open = false;
	vi.unstubAllGlobals();
});
