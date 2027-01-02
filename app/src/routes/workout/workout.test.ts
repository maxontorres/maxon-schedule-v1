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
	goto.mockClear();
});
afterEach(() => { if (app) void unmount(app); app = undefined; document.body.innerHTML = ''; vi.useRealTimers(); });

test('shows the session, its totals and one button per training day', () => {
	open('2030-01-14');
	expect($('#workout-title').textContent).toBe('Monday workout');
	expect([...document.querySelectorAll('#workout-total li')].map((item) => item.textContent)).toEqual(['2 exercises', '5 working sets']);
	expect($('.workout-muscles').textContent).toBe('Shoulders, biceps, triceps, forearms');
	expect($('#workout-plan-status').textContent).toBe('Test plan · from Jan 7');
	expect($('#workout-muscle img').getAttribute('src')).toBe('/icons/muscles-arms.png');
	expect($('#workout-notes').textContent).toContain('Warm-up: 5 minutes');
	expect([...document.querySelectorAll('#workout-head th')].map((cell) => cell.textContent)).toEqual(['#', 'Image', 'Exercise', 'Load', 'Sets × reps', 'How was it?']);
	expect([...document.querySelectorAll('#workout-days button')].map((item) => item.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
	click($('#workout-days button[value="wednesday"]'));
	expect(goto).toHaveBeenCalledWith('/workout/2030-01-16', { replace: true, reset: false });
});

test('the summary counts finished exercises, and only once the day has come', () => {
	open('2030-01-14');
	expect($('.workout-page-header .workout-progress p').textContent).toBe('0 of 2 done');
	expect(document.querySelector('.workout-complete-badge')).toBeNull();
	click(label('Hammer Curl: done'));
	expect($('.workout-page-header .workout-progress p').textContent).toBe('1 of 2 done');
	expect(document.querySelector('.workout-complete-badge')).toBeNull();
	expect([...document.querySelectorAll('.workout-page-header .workout-progress-bar span')].map((part) => part.classList.contains('is-done'))).toEqual([true, false]);
	click(label('Test Carry: done'));
	expect($('.workout-page-header .workout-complete-badge').textContent).toBe('Session complete');
	expect($('.workout-summary .workout-complete-badge svg').getAttribute('aria-hidden')).toBe('true');
	click(label('Test Carry: done'));
	expect(document.querySelector('.workout-complete-badge')).toBeNull();
	click(label('Test Carry: done'));
	open('2030-01-14');
	expect($('.workout-summary .workout-complete-badge')).not.toBeNull();
	open('2030-01-16');
	expect(document.querySelector('.workout-progress')).toBeNull();
	expect(document.querySelector('.workout-complete-badge')).toBeNull();
});

test('the arrows change week and the week number follows', () => {
	open('2030-01-14');
	expect($('#workout-week-number').textContent).toBe('Week 3');
	click(label('Previous week'));
	expect(goto).toHaveBeenLastCalledWith('/workout/2030-01-07', { replace: true, reset: false });
	click(label('Next week'));
	expect(goto).toHaveBeenLastCalledWith('/workout/2030-01-21', { replace: true, reset: false });
	open('2030-01-21');
	expect($('#workout-week-number').textContent).toBe('Week 4');
});

test('another week offers a way back, and today is marked', () => {
	open('2030-01-16');
	expect(document.querySelector('#workout-this-week')).toBeNull();
	expect([...document.querySelectorAll('#workout-days .is-today')].map((item) => item.getAttribute('aria-label'))).toEqual(['Monday, Jan 14, today']);
	open('2030-01-23');
	expect(document.querySelector('#workout-days .is-today')).toBeNull();
	click(button('Back to this week'));
	expect(goto).toHaveBeenLastCalledWith('/workout/2030-01-14', { replace: true, reset: false });
	expect(document.activeElement).toBe($('#workout-title'));
});

test('marking saves the target, toggles and keeps focus', () => {
	open('2030-01-14');
	click(label('Hammer Curl: Easy'));
	expect(store.log['2030-01-14'].exercises).toEqual({ 'Hammer Curl': { load: '10 kg/hand', reps: '3 × 8', effort: 'easy' } });
	expect(document.activeElement).toBe(label('Hammer Curl: Easy'));
	expect($('.effort-next').textContent).toBe('Next time: time to increase. Try 12 kg/hand.');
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

test('Edit weights changes, adds and resets weights, and nothing is editable before', () => {
	const save = () => { $('#workout-weights').dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true })); flushSync(); };
	const curl = 'Hammer Curl: weight in kg/hand', carry = 'Test Carry: weight in kg';
	open('2030-01-14');
	expect(document.querySelector('td.load :is(input, button)')).toBeNull();
	click(button('Edit weights'));
	type(label(curl), '11');
	click(button('Cancel'));
	expect(document.querySelector('td.load input')).toBeNull();
	click(button('Edit weights'));
	expect(label(curl).value).toBe('10');
	type(label(curl), 'heavy');
	save();
	expect($('#workout-weights .effort-error').textContent).toBe('Hammer Curl: enter a weight, for example 12.5.');
	type(label(curl), '12,5');
	type(label(carry), '20');
	failing.value = true;
	save();
	expect($('#workout-weights .effort-error').textContent).toContain('Could not save');
	failing.value = false;
	save();
	expect(store.targets['2030-01-14']).toEqual({ 'Hammer Curl': '12.5 kg/hand', 'Test Carry': '20 kg' });
	expect([...document.querySelectorAll('td.load .value')].map((cell) => cell.textContent)).toEqual(['12.5 kg/hand', '20 kg']);
	expect(document.activeElement).toBe(button('Edit weights'));
	click(label('Hammer Curl: done'));
	click(button('Edit weights'));
	type(label(curl), '14');
	save();
	expect(store.log['2030-01-14'].exercises?.['Hammer Curl']).toEqual({ load: '14 kg/hand', reps: '3 × 8' });
	click(button('Edit weights'));
	type(label(curl), '');
	save();
	expect(store.targets['2030-01-14']).toEqual({ 'Test Carry': '20 kg' });
	expect(store.log['2030-01-14'].exercises?.['Hammer Curl'].load).toBe('10 kg/hand');
});

test('future sessions are switched off, and bad dates go home', () => {
	open('2030-01-16');
	expect(label('Test Squat: done').disabled).toBe(true);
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
