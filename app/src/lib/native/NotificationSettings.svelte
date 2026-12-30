<script lang="ts">
	import { store } from '#lib/data/store.svelte.ts';
	import { formatScheduleTime } from '#lib/domain/schedule.ts';
	import { isNative, notifications } from './notifications.svelte.ts';
	import { notifiable } from './plan.ts';

	const activities = $derived(isNative && store.routine ? notifiable(store.routine).sort((a, b) => a.start - b.start) : []);
	let busy = $state(false);

	async function toggle() {
		busy = true;
		try { await notifications.setOn(!notifications.settings.on); }
		catch { notifications.failed = true; }
		finally { busy = false; }
	}
</script>

{#if isNative}
	<section class="panel notifications" aria-labelledby="notifications-title">
		<h2 id="notifications-title">Notifications</h2>
		<p>Get a notification when each activity starts. This setting is for this phone only.</p>
		<button class="text-button" type="button" disabled={busy} onclick={toggle}>
			{notifications.settings.on ? 'Turn off notifications' : 'Turn on notifications'}
		</button>
		<div role="status">
			{#if notifications.blocked}
				<p>Android is blocking notifications. Allow them for Maxon Agenda in the phone's settings, then try again.</p>
			{:else if notifications.failed}
				<p>Notifications could not be set. Close the app and open it again.</p>
			{:else if notifications.settings.on && !notifications.exact}
				<p>They may come a few minutes late. To fix this, allow "Alarms &amp; reminders" for Maxon Agenda in the phone's settings.</p>
			{/if}
		</div>
		{#if notifications.settings.on}
			<p>Open the app at least once every 3 days to keep them coming.</p>
			<fieldset>
				<legend>Notify me about</legend>
				{#each activities as activity (activity.uuid)}
					<label>
						<input
							type="checkbox"
							checked={!notifications.settings.muted.includes(activity.uuid)}
							onchange={(event) => notifications.setMuted(activity.uuid, !event.currentTarget.checked)}
						/>
						<span>{activity.title}</span>
						<span class="time">{formatScheduleTime(activity.start)}</span>
					</label>
				{/each}
			</fieldset>
		{/if}
	</section>
{/if}

<style>
	.notifications { justify-items: start; }
	fieldset { justify-self: stretch; min-width: 0; margin: 0; padding: 4px 12px; border: 1px solid var(--line); }
	label { display: flex; align-items: center; gap: 10px; min-height: 44px; }
	label span:first-of-type { flex: 1; min-width: 0; overflow-wrap: anywhere; }
	input { width: 20px; height: 20px; margin: 0; flex: none; }
	.time { color: var(--muted); white-space: nowrap; }
</style>
