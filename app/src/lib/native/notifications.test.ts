// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Routine } from '#lib/types.ts';

const plugin = vi.hoisted(() => ({
	requestPermissions: vi.fn(), getPending: vi.fn(), cancel: vi.fn(), areEnabled: vi.fn(), checkExactNotificationSetting: vi.fn(),
	createChannel: vi.fn(), schedule: vi.fn()
}));
const app = vi.hoisted(() => ({ listeners: {} as Record<string, (event: never) => void>, exitApp: vi.fn() }));
const auth = vi.hoisted(() => ({ ready: true, user: { id: 'me' } as object | null }));
const store = vi.hoisted(() => ({ ready: true, routine: null as Routine | null }));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android' } }));
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: plugin }));
vi.mock('@capacitor/app', () => ({ App: {
	exitApp: app.exitApp,
	addListener: async (name: string, listener: never) => { app.listeners[name] = listener; return { remove() {} }; }
} }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('#lib/data/auth.svelte.ts', () => ({ auth }));
vi.mock('#lib/data/store.svelte.ts', () => ({ store }));

const { notifications, startNative } = await import('./notifications.svelte.ts');
const settle = () => vi.advanceTimersByTimeAsync(600);
let stop = () => {};

beforeEach(() => {
	vi.useFakeTimers({ now: new Date('2026-03-04T00:00:00Z') });
	vi.clearAllMocks();
	plugin.requestPermissions.mockResolvedValue({ display: 'granted' });
	plugin.getPending.mockResolvedValue({ notifications: [{ id: 7, title: 'old', body: '' }] });
	plugin.areEnabled.mockResolvedValue({ value: true });
	plugin.checkExactNotificationSetting.mockResolvedValue({ exact_alarm: 'granted' });
	Object.assign(auth, { ready: true, user: { id: 'me' } });
	store.ready = true;
	store.routine = {
		timezone: 'Asia/Bangkok', timezoneLabel: '', maidDays: [], holidays: [], plates: [], foodGroups: [], nutrition: [],
		sections: [{ uuid: 's', id: 'phase-day', title: 'Day', items: [{
			uuid: 'u', id: 'activity-a', title: 'Sample', sectionTitle: 'Day', start: 480, end: 540, days: [0, 1, 2, 3, 4, 5, 6], icon: 'x', color: 'mint',
			optional: false, showEnd: true, training: false, classDaysOnly: false, nowOnly: false, closedDates: []
		}] }]
	};
	localStorage.clear();
	stop = startNative();
});
afterEach(() => { stop(); vi.useRealTimers(); });

it('starts off, then replaces the old ones when turned on', async () => {
	await settle();
	expect(plugin.schedule).not.toHaveBeenCalled();
	await notifications.setOn(true);
	await settle();
	expect(plugin.cancel).toHaveBeenLastCalledWith({ notifications: [{ id: 7 }] });
	const { notifications: sent } = plugin.schedule.mock.calls[0][0];
	expect(sent).toHaveLength(3);
	expect(sent[0]).toMatchObject({ title: 'Sample', isExactNotification: true, schedule: { at: new Date('2026-03-04T01:00:00Z'), allowWhileIdle: true } });
	expect(JSON.parse(localStorage.getItem('agenda-notifications')!)).toEqual({ on: true, muted: [] });
});
it('falls back to inexact alarms on resume', async () => {
	await settle();
	plugin.checkExactNotificationSetting.mockResolvedValue({ exact_alarm: 'denied' });
	plugin.schedule.mockClear();
	app.listeners.resume(undefined as never);
	await settle();
	expect(plugin.schedule.mock.calls[0][0].notifications[0].isExactNotification).toBe(false);
	expect(notifications.exact).toBe(false);
});
it('cancels everything after signing out, but touches nothing while loading', async () => {
	await settle();
	vi.clearAllMocks();
	Object.assign(store, { ready: false, routine: null });
	app.listeners.resume(undefined as never);
	await settle();
	expect(plugin.cancel).not.toHaveBeenCalled();
	auth.user = null;
	app.listeners.resume(undefined as never);
	await settle();
	expect(plugin.cancel).toHaveBeenCalled();
	expect(plugin.schedule).not.toHaveBeenCalled();
});
it('stays off when permission is refused', async () => {
	await notifications.setOn(false);
	plugin.requestPermissions.mockResolvedValue({ display: 'denied' });
	await notifications.setOn(true);
	expect(notifications.settings.on).toBe(false);
	expect(notifications.blocked).toBe(true);
});
it('closes the app from the first page and goes back elsewhere', () => {
	const back = vi.spyOn(history, 'back').mockImplementation(() => {});
	app.listeners.backButton({ canGoBack: true } as never);
	expect(app.exitApp).toHaveBeenCalledOnce();
	history.pushState(null, '', '/settings');
	app.listeners.backButton({ canGoBack: true } as never);
	expect(back).toHaveBeenCalledOnce();
	history.replaceState(null, '', '/');
});
