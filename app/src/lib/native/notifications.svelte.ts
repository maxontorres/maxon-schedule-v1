import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { goto } from '$app/navigation';
import { auth } from '#lib/data/auth.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import { planNotifications, type NotificationSettings } from './plan.ts';

export { planNotifications };

const storageKey = 'agenda-notifications', channelId = 'activities', daysAhead = 3;
export const isNative = Capacitor.getPlatform() === 'android';

function savedSettings(): NotificationSettings {
	try {
		const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
		return { on: saved.on === true, muted: Array.isArray(saved.muted) ? saved.muted : [] };
	} catch { return { on: false, muted: [] }; }
}

class Notifications {
	settings = $state<NotificationSettings>(isNative ? savedSettings() : { on: false, muted: [] });
	blocked = $state(false); // turned off for this app in Android's settings
	exact = $state(true);
	failed = $state(false);

	#save(settings: NotificationSettings) {
		this.settings = settings;
		try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch { /* still applies until the app closes */ }
	}
	async setOn(on: boolean) {
		if (on) {
			const { display } = await LocalNotifications.requestPermissions();
			this.blocked = display !== 'granted';
			if (this.blocked) return;
		}
		this.#save({ ...this.settings, on });
	}
	setMuted(uuid: string, muted: boolean) {
		const others = this.settings.muted.filter((id) => id !== uuid);
		this.#save({ ...this.settings, muted: muted ? [...others, uuid] : others });
	}
}
export const notifications = new Notifications();

async function reschedule() {
	// Signed out: nothing private may keep appearing. Still loading: leave what is scheduled alone.
	const signedOut = auth.ready && !auth.user;
	if (!signedOut && (!store.ready || !store.routine)) return;
	const { settings } = notifications;
	const { notifications: pending } = await LocalNotifications.getPending();
	if (pending.length) await LocalNotifications.cancel({ notifications: pending.map(({ id }) => ({ id })) });
	if (signedOut || !settings.on || !store.routine) return;
	notifications.blocked = !(await LocalNotifications.areEnabled()).value;
	if (notifications.blocked) return;
	// Asking for an exact alarm without permission would open Android's settings, so check first.
	const exact = notifications.exact = (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted';
	const planned = planNotifications(store.routine, new Date(), daysAhead, settings);
	if (!planned.length) return;
	await LocalNotifications.createChannel({ id: channelId, name: 'Activities', description: 'When an activity starts', importance: 4 });
	await LocalNotifications.schedule({
		notifications: planned.map(({ at, ...entry }) => ({ ...entry, channelId, isExactNotification: exact, schedule: { at, allowWhileIdle: true } }))
	});
}

// One run at a time; changes that arrive during a run cause one more. The delay groups quick changes.
let timer: ReturnType<typeof setTimeout> | undefined, running = false, again = false;
function requestReschedule() {
	clearTimeout(timer);
	timer = setTimeout(async () => {
		if (running) { again = true; return; }
		running = true;
		try { await reschedule(); notifications.failed = false; }
		catch (error) { console.error('Could not schedule notifications', error); notifications.failed = true; }
		running = false;
		if (again) { again = false; requestReschedule(); }
	}, 500);
}

function goBack({ canGoBack }: { canGoBack: boolean }) {
	const dialog = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1);
	if (dialog) {
		// As Escape does: `cancel` first, so a dialog can refuse.
		if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
	} else if (location.pathname === '/' || location.pathname === '/login') void App.exitApp();
	else if (canGoBack) history.back();
	else void goto('/', { replace: true });
}

// Page content scrolls under the clear status bar, so keep a strip of the page color behind its icons.
function addStatusStrip() {
	const strip = document.createElement('div');
	strip.style.cssText = 'position:fixed;inset:0 0 auto;height:env(safe-area-inset-top);background:var(--desk);z-index:50;pointer-events:none';
	document.body.append(strip);
	return strip;
}

// Call once from the root layout. Returns a function that undoes it; does nothing on the web.
export function startNative(): () => void {
	if (!isNative) return () => {};
	const strip = addStatusStrip();
	const listeners = [App.addListener('backButton', goBack), App.addListener('resume', requestReschedule)];
	const stopEffects = $effect.root(() => {
		$effect(() => {
			void [store.ready, store.routine, auth.ready, auth.user, notifications.settings];
			requestReschedule();
		});
	});
	return () => {
		stopEffects();
		clearTimeout(timer);
		strip.remove();
		for (const listener of listeners) void listener.then((handle) => handle.remove());
	};
}
