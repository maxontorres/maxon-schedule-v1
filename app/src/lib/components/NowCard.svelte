<script lang="ts">
	import { flushSync } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PlaceTag from '#lib/components/PlaceTag.svelte';
	import { formatClock, shiftDay } from '#lib/domain/dates.ts';
	import { activityLabel, allActivities, durationLabel, formatScheduleTime, getScheduleState, scheduleDayLabel } from '#lib/domain/schedule.ts';
	import { workoutForDate } from '#lib/domain/workouts.ts';
	import type { Iso, Routine } from '#lib/types.ts';
	import { clock, view } from '#lib/ui.svelte.ts';

	let { routine }: { routine: Routine } = $props();
	const live = $derived(getScheduleState(clock.now, allActivities(routine), routine.timezone));
	const { current, also, next, until, minute } = $derived(live);
	const today = $derived(clock.today);
	const nextDate = $derived(next ? shiftDay(today, Math.floor(next.start / 1440)) : today);
	const tracked = $derived(!!current && until !== undefined && until > current.start);
	const progress = $derived(current && until !== undefined && until > current.start
		? Math.min(100, Math.max(0, (minute - current.start) / (until - current.start) * 100)) : 0);
	const nextDay = $derived(next ? scheduleDayLabel(next.start).replace(' · ', '\n') : '');
	const workoutIcon = (activity: NonNullable<typeof current>, iso: Iso) => activity.workouts ? workoutForDate(activity, iso).workout?.icon : undefined;

	// The row must be on screen before the browser follows the link, so this runs first and at once.
	function show(iso: Iso) { flushSync(() => view.choose(iso)); }
</script>

<section tabindex="-1" id="now" class="now-card" aria-labelledby="now-heading">
	<div class="now-top"><h2 id="now-heading"><span class="status-dot" aria-hidden="true"></span><span id="now-label">{view.displayedDay === today ? 'Now' : 'Now · Today'}</span></h2><span class="now-clock"><span id="now-time">{formatClock(clock.now, routine.timezone)}</span> <span class="now-zone">{routine.timezoneLabel}</span></span></div>
	<div id="now-content" class="now-content" role="status" aria-live="polite" aria-atomic="true">
		<div class="now-main">
			<span id="now-icon" aria-hidden="true">{#if current}<Icon activity={current} icon={workoutIcon(current, today)} />{:else}<Icon activity={{ icon: 'free', color: 'free' }} />{/if}</span>
			<div>
				<h3><a id="now-activity" href={current && !current.nowOnly ? `#${current.id}` : '#now'} onclickcapture={() => show(today)}>{current ? activityLabel(current, today) : 'Free time'}</a></h3>
				<p id="now-until">{until === undefined ? 'Nothing else scheduled' : `${durationLabel(until - minute)} left`}</p>
				<p id="now-place" hidden={!current?.place}>{#if current?.place}<PlaceTag name={current.place.name} />{/if}</p>
				<p id="now-also" hidden={!also}>{also ? `Also now: ${activityLabel(also, today)} · until ${formatScheduleTime(also.end)}` : ''}</p>
			</div>
		</div>
		<div id="now-track" class="now-track" aria-hidden="true" hidden={!tracked}>
			<div class="now-progress"><span id="now-bar" style:width="{progress}%"></span></div>
			<div class="now-range"><span id="now-from">{current ? formatScheduleTime(current.start) : ''}</span><span id="now-to">{until === undefined ? '' : `${scheduleDayLabel(until)}${formatScheduleTime(until)}`}</span></div>
		</div>
		<div class="now-next">
			<p class="next-heading">Up next</p>
			<div class="next-row">
				<span id="next-icon" aria-hidden="true">{#if next}<Icon activity={next} icon={workoutIcon(next, nextDate)} />{/if}</span>
				<span class="next-text"><a id="next-activity" href={next && !next.nowOnly ? `#${next.id}` : '#now'} onclickcapture={() => show(nextDate)}>{next ? activityLabel(next, nextDate) : 'Nothing scheduled'}</a><span id="next-place" hidden={!next?.place}>{#if next?.place}<PlaceTag name={next.place.name} />{/if}</span></span>
				<!-- #next-time keeps white space, so it stays on one line here. -->
				<span class="next-when"><span id="next-in" class="next-chip" hidden={!next}>{next ? `in ${durationLabel(next.start - minute)}` : ''}</span><p id="next-time">{#if next}{#if nextDay}<span class="next-day">{nextDay}</span>{/if}<span>{formatScheduleTime(next.start)}</span>{/if}</p></span>
			</div>
		</div>
	</div>
</section>
