<script lang="ts">
	import { afterNavigate, goto, onNavigate } from '$app/navigation';
	import ExerciseDialog from '#lib/components/ExerciseDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import WorkoutIncrease from '#lib/components/WorkoutIncrease.svelte';
	import { setExerciseLog, setTarget } from '#lib/data/actions.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { exerciseArt, muscleGroupArt, muscleNames } from '#lib/domain/art.ts';
	import { dayTitle, formatClassDate, formatShortMonthDay, formatWeekTextDate, mondayOf, shiftDay, weekdays, weekNumber } from '#lib/domain/dates.ts';
	import { allActivities, closedOnDate } from '#lib/domain/schedule.ts';
	import { effortLabels, hasGymLog, loadUnit, nextTargetText, parseLoad, progressWorkout, typedLoad, workoutForDate, type ProgressExercise } from '#lib/domain/workouts.ts';
	import type { Effort, ExerciseEntry, Iso } from '#lib/types.ts';
	import { clock, openWeekText } from '#lib/ui.svelte.ts';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();

	const date = $derived(params.date);
	const gym = $derived(store.routine ? allActivities(store.routine).find((item) => item.workouts) : undefined);
	const selected = $derived(gym && workoutForDate(gym, date));
	const workout = $derived(gym && selected ? progressWorkout(gym, selected, store.log, store.targets) : undefined);
	const exercises: ProgressExercise[] = $derived(workout?.exercises ?? []);
	const dayButtons = $derived(
		[1, 2, 3, 4, 5, 6, 0].map((index) => weekdays[index]).flatMap((day, offset) => {
			// A day counts if the undated routine or that week's plan trains on it.
			const iso = shiftDay(mondayOf(date), offset);
			return gym && (gym.workouts?.[day] || workoutForDate(gym, iso).workout) ? [{ day, iso }] : [];
		})
	);
	const planStatus = $derived.by(() => {
		if (!gym || !selected) return '';
		const status = selected.plan
			? `${selected.plan.title} · ${selected.plan.endDate ? `${formatShortMonthDay(selected.plan.startDate)} to ${formatShortMonthDay(selected.plan.endDate)}` : `from ${formatShortMonthDay(selected.plan.startDate)}`}`
			: selected.status === 'missing'
				? 'No weekly plan supplied for this date. New targets are not carried forward.'
				: 'Reference routine · these targets have no saved training date.';
		return `${selected.workout && closedOnDate(gym, date) ? `${gym.title} closed on this date. ` : ''}${status}`;
	});
	const notes = $derived(
		[workout?.warmup && `Warm-up: ${workout.warmup}`, workout?.priority, ...(selected?.plan?.notes ?? [])].filter(Boolean)
	);
	const muscleArt = $derived(workout?.icon ? muscleGroupArt[workout.icon] : undefined);
	const stats = $derived.by(() => {
		const count = exercises.length;
		if (!count) return [];
		const sets = exercises.map((exercise) => parseInt(exercise.sets ?? '', 10));
		const list = [{ value: String(count), label: count === 1 ? 'exercise' : 'exercises' }];
		if (sets.every(Number.isFinite)) list.push({ value: String(sets.reduce((sum, value) => sum + value, 0)), label: 'working sets' });
		if (workout?.duration) {
			const minutes = workout.duration.match(/^([\d–-]+) min(?:ute)?s?$/)?.[1];
			list.push(minutes ? { value: minutes, label: 'minutes' } : { value: workout.duration, label: 'duration' });
		}
		return list;
	});
	const emptyText = $derived(
		!selected?.workout
			? 'No gym session scheduled for this date.'
			: selected.status === 'missing'
				? "Send this week's training plan to add its exercises and weights."
				: 'No exercises added for this day yet.'
	);

	// Only show the Load, Sets, Rest and Before next columns when at least one exercise that day fills them in.
	// Load also shows while weights are edited.
	const allColumns = [['load', 'Load'], ['sets', 'Sets × reps'], ['rest', 'Rest'], ['transition', 'Before next']] as const;
	const columns = $derived(allColumns.filter(([key]) => (key === 'load' && editing) || exercises.some((exercise) => exercise[key])));

	// Logging is only for supplied weeks: what was actually done sits beside the targets.
	const loggable = $derived(selected?.status === 'dated' && exercises.length > 0);
	const logged = $derived(loggable && hasGymLog(store.log[date]) ? store.log[date] : undefined);
	// Future sessions show the buttons too, switched off until the day comes.
	const early = $derived(loggable && date > clock.today);
	const doneCount = $derived(exercises.filter(({ name }) => isFinished(logged?.exercises?.[name])).length);
	const sessionComplete = $derived(loggable && !early && doneCount === exercises.length);
	const effortTitle = $derived(early ? `How was it? (opens ${formatClassDate(date)})` : 'How was it?');

	let markFailed = $state.raw<{ date: Iso; name: string } | null>(null);
	// The typed weight of each exercise while Edit weights is on.
	let editing = $state<Record<string, string> | null>(null);
	let editError = $state('');
	let editButton = $state<HTMLButtonElement>();
	let title = $state<HTMLElement>();
	let fromAgenda = false;
	let detail = $state.raw<{ exercise: ProgressExercise; index: number; count: number } | null>(null);
	let detailOpen = $state(false);
	// Lock In folds the session notes so the exercises come sooner; the other themes always show them.
	const notesOpen = document.documentElement.dataset.theme !== 'lock-in';

	$effect(() => {
		if (store.ready && !gym) void goto('/', { replace: true });
	});
	afterNavigate((navigation) => {
		if (navigation.from?.route.id === '/workout/[date]') return;
		// Only step back when the agenda really is the entry before this one.
		fromAgenda = navigation.from?.route.id === '/' && !(navigation.type === 'popstate' && navigation.delta < 0);
		title?.focus({ preventScroll: true });
	});
	onNavigate((navigation) => {
		const id = gym?.id;
		if (navigation.to?.route.id === '/' && id) return () => document.getElementById(id)?.querySelector<HTMLElement>('.workout-overview')?.focus({ preventScroll: true });
	});
	function back() {
		// Going back in history restores the agenda's scroll position.
		if (fromAgenda) history.back();
		else void goto('/');
	}
	// Day browsing stays within one history entry.
	function chooseDay(iso: Iso) {
		markFailed = editing = null;
		void goto(`/workout/${iso}`, { replace: true, reset: false });
	}

	function backToThisWeek() {
		chooseDay(clock.today);
		// The button disappears, so the keyboard focus needs somewhere to go.
		title?.focus({ preventScroll: true });
	}

	function isFinished(entry?: ExerciseEntry) {
		return !!(entry?.load || entry?.reps);
	}
	function filled(entry: ExerciseEntry): ExerciseEntry | null {
		const kept = Object.entries(entry).filter(([, value]) => value);
		return kept.length ? Object.fromEntries(kept) : null;
	}
	// One tap marks an exercise done at its target; a rating also marks it done. Tapping again undoes it.
	function markExercise(exercise: ProgressExercise, choice: 'done' | Effort) {
		const { load, reps, effort, ...rest } = store.log[date]?.exercises?.[exercise.name] ?? {};
		const finished = !!(load || reps);
		let entry: ExerciseEntry = rest;
		if (choice !== 'done' || !finished) {
			entry = { ...rest, ...(finished ? { load, reps } : { load: exercise.load, reps: exercise.sets || 'Done' }) };
			if (choice !== 'done' && effort !== choice) entry.effort = choice;
		}
		markFailed = null;
		try {
			setExerciseLog(date, exercise.name, filled(entry));
		} catch {
			markFailed = { date, name: exercise.name };
		}
	}
	function typedStart(load?: string) {
		return String(parseLoad(load)?.value ?? '');
	}
	function toggleEdit() {
		editError = '';
		editing = editing ? null : Object.fromEntries(exercises.map(({ name, load }) => [name, typedStart(load)]));
	}
	function saveWeights(event: SubmitEvent) {
		event.preventDefault();
		if (!editing) return;
		const changes: [name: string, load: string | null][] = [];
		for (const { name, load } of exercises) {
			const typed = (editing[name] ?? '').trim();
			if (typed === typedStart(load)) continue;
			const next = typed ? typedLoad(load, typed) : null;
			if (typed && !next) {
				editError = `${name}: enter a weight, for example 12.5.`;
				return;
			}
			changes.push([name, next]);
		}
		if (!changes.every(([name, load]) => saveLoad(name, load))) {
			editError = 'Could not save. Allow browser storage and try again.';
			return;
		}
		editing = null;
		editError = '';
		editButton?.focus({ preventScroll: true });
	}
	// A changed weight is that day's target; an empty one goes back to the plan's. If the exercise is already done, it is also the weight used.
	function saveLoad(name: string, load: string | null) {
		if (!pickLoad(name, load)) return false;
		const entry = store.log[date]?.exercises?.[name];
		if (!isFinished(entry)) return true;
		try {
			setExerciseLog(date, name, filled({ ...entry, load: exercises.find((exercise) => exercise.name === name)?.load }));
			return true;
		} catch {
			return false;
		}
	}
	function pickLoad(name: string, load: string | null) {
		markFailed = null;
		try {
			setTarget(date, name, load);
			return true;
		} catch {
			return false;
		}
	}

</script>

<!-- Shown in the summary on wide screens, and in the sticky header on phones and tablets. -->
{#snippet progress()}
	{#if loggable && !early}
		<div class={['workout-progress', sessionComplete && 'is-complete']}>
			{#if sessionComplete}
				<p class="workout-complete-badge"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.5 10 17l8.5-9.5" /></svg>Session complete</p>
			{:else}
				<p>{doneCount} of {exercises.length} done</p>
			{/if}
			<div class="workout-progress-bar" aria-hidden="true">
				{#each exercises as exercise, index (index)}<span class={{ 'is-done': isFinished(logged?.exercises?.[exercise.name]) }}></span>{/each}
			</div>
		</div>
	{/if}
{/snippet}

{#if gym && selected}
	<main id="workout-page" class="workout-page" aria-labelledby="workout-title">
		<header class="workout-page-header">
			<button id="workout-back" class="workout-close" type="button" onclick={back}>← Back to schedule</button>{@render progress()}<span>Maxon Agenda / Gym</span>
		</header>
		<section class="workout-intro">
			<p class="workout-eyebrow">Training plan</p>
			<div class="workout-heading">
				<h1 id="workout-title" tabindex="-1" bind:this={title}>{dayTitle(selected.day)} workout</h1>
				<div class="workout-week week-arrows">
					{#if mondayOf(date) !== mondayOf(clock.today)}<button type="button" id="workout-this-week" class="workout-this-week" onclick={backToThisWeek}>Back to this week</button>{/if}
					<button type="button" id="workout-previous-week" aria-label="Previous week" title="Previous week" onclick={() => chooseDay(shiftDay(date, -7))}>‹</button>
					<p id="workout-week-number" aria-live="polite">Week {weekNumber(date)}</p>
					<button type="button" id="workout-next-week" aria-label="Next week" title="Next week" onclick={() => chooseDay(shiftDay(date, 7))}>›</button>
				</div>
			</div>
			<div id="workout-days" class="workout-days" role="group" aria-label="Training days in week {weekNumber(date)}">
				{#each dayButtons as { day, iso } (day)}
					<button class={['text-button', iso === clock.today && 'is-today']} type="button" value={day} aria-label="{formatWeekTextDate(iso)}{iso === clock.today ? ', today' : ''}" aria-pressed={iso === date} onclick={() => chooseDay(iso)}>
						<span>{dayTitle(day).slice(0, 3)}</span><strong>{formatShortMonthDay(iso)}</strong>
					</button>
				{/each}
			</div>
			<div id="workout-muscle" class="workout-summary">
				{#if muscleArt}
					<span class="icon icon--art workout-muscle-map"><img src={muscleArt.src} alt={muscleArt.alt} width="384" height="384" /></span>
				{:else}
					<Icon activity={gym} icon={workout?.icon} />
				{/if}
				<div>
					<h2>{workout ? workout.muscleGroup || 'Muscle group not set' : 'No gym session'}{workout?.optional ? ' (optional)' : ''}</h2>
					{#if muscleArt && workout?.icon}<p class="workout-muscles">{muscleNames[workout.icon]}</p>{/if}
					{#if stats.length}
						<ul id="workout-total" class="workout-stats">
							{#each stats as { value, label } (label)}<li><strong>{value}</strong> <span>{label}</span></li>{/each}
						</ul>
					{/if}
					{@render progress()}
					<p id="workout-plan-status" class="workout-plan-status" role="status">{planStatus}</p>
				</div>
			</div>
			<details id="workout-more" class="workout-more" open={notesOpen}>
				<summary>Session notes</summary>
				<div id="workout-notes" class="workout-notes">
					{#each notes as note, index (index)}<p>{note}</p>{/each}
				</div>
				<p class="workout-week-actions">
					<button id="workout-week-text" class="text-button" type="button" aria-haspopup="dialog" aria-controls="week-text-dialog" onclick={() => openWeekText({ iso: date, trainingOnly: true })}>View or download this week as text</button>
					<button id="workout-report" class="text-button" type="button" aria-haspopup="dialog" aria-controls="week-text-dialog" onclick={() => openWeekText({ iso: date, trainingOnly: true, report: true })}>Fitness report</button>
				</p>
			</details>
		</section>
		<section class="workout-session" aria-label="Exercises in order">
			{#if loggable}
				<div class="workout-tools">
					<button id="workout-edit-weights" class="text-button" type="button" bind:this={editButton} onclick={toggleEdit}>{editing ? 'Cancel' : 'Edit weights'}</button>
				</div>
			{/if}
			<div id="workout-table" class="workout-table" hidden={!exercises.length}>
				<table>
					<thead id="workout-head">
						<tr>
							<th class="num">#</th>
							<th class="illustration">Image</th>
							<th class="name">Exercise</th>
							{#each columns as [key, label] (key)}<th class={key}>{label}</th>{/each}
							{#if loggable}
								<th class="effort">{effortTitle}</th>
							{/if}
						</tr>
					</thead>
					<tbody id="workout-exercises">
						{#each exercises as exercise, index (`${date}|${index}|${exercise.name}`)}
							{const art = $derived(exerciseArt[exercise.name])}
							<tr>
								<td class="num">{index + 1}</td>
								<td class="illustration">
									{#if art}
										<button
											class="exercise-preview"
											type="button"
											aria-label="View {exercise.name} details"
											aria-haspopup="dialog"
											aria-controls="exercise-dialog"
											onclick={() => {
												detail = { exercise, index, count: exercises.length };
												detailOpen = true;
											}}>
											<picture>
												{#if art.still}<source media="(prefers-reduced-motion: reduce)" srcset={art.still} />{/if}
												<img class="exercise-illustration" src={art.src} alt={art.alt} />
											</picture>
										</button>
									{/if}
								</td>
								<td class="name"><strong>{exercise.name}</strong>{#if exercise.tip}<span class="tip">{exercise.tip}</span>{/if}</td>
								{#each columns as [key, label] (key)}
									<td class={key} data-label={label}>
										{#if key === 'load' && editing}
											<span class="load-input">
												<input class="student-input" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" form="workout-weights" placeholder="Weight" aria-label="{exercise.name}: weight{loadUnit(exercise.load) && ` in ${loadUnit(exercise.load)}`}" bind:value={() => editing?.[exercise.name] ?? '', (value) => { if (editing) editing[exercise.name] = value; }} />
												{loadUnit(exercise.load)}
											</span>
										{:else}
											<span class="value">{exercise[key] || '—'}</span>
										{/if}
										{#if key === 'load' && exercise.change}<span class="change">{exercise.change}</span>{/if}
										{#if key === 'load' && exercise.last?.load}<span class="last-load">Last: {exercise.last.load}</span>{/if}
									</td>
								{/each}
								{#if loggable}
									{const entry = $derived(logged?.exercises?.[exercise.name])}
									{const finished = $derived(isFinished(entry))}
									{const next = $derived(entry && finished ? nextTargetText(gym, date, exercise.name, entry, store.log) : '')}
									<td class="effort">
										{#if exercise.increase && !finished}
											<WorkoutIncrease {exercise} onpick={(load) => pickLoad(exercise.name, load)} />
										{/if}
										<p class="effort-title">{effortTitle}</p>
										<div class="effort-buttons">
											<button type="button" class="text-button effort-done" aria-pressed={finished} aria-label="{exercise.name}: done" disabled={early} onclick={() => markExercise(exercise, 'done')}>{finished ? '✓ Done' : 'Mark done'}</button>
											{#each ['easy', 'moderate'] as const as choice (choice)}
												<button type="button" class="text-button effort-{choice}" aria-pressed={finished && entry?.effort === choice} aria-label="{exercise.name}: {effortLabels[choice]}" disabled={early} onclick={() => markExercise(exercise, choice)}>{effortLabels[choice]}</button>
											{/each}
										</div>
										{#if markFailed?.date === date && markFailed.name === exercise.name}
											<span class="effort-error" role="alert">Could not save. Allow browser storage and try again.</span>
										{/if}
										{#if entry}
											<div class="done">
												<span class="value">{[entry.load, entry.reps].filter(Boolean).join(' · ') || '—'}</span>
												{#if entry.note}<span class="tip">{entry.note}</span>{/if}
											</div>
											{#if next}<span class="effort-next">{next}</span>{/if}
										{/if}
									</td>
								{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			{#if editing}
				<form id="workout-weights" class="workout-weights" onsubmit={saveWeights}>
					{#if editError}<p class="effort-error" role="alert">{editError}</p>{/if}
					<button class="text-button" type="submit">Save weights</button>
				</form>
			{/if}
			<p id="workout-empty" class="workout-empty" hidden={exercises.length > 0}>{emptyText}</p>
		</section>
	</main>
	<ExerciseDialog exercise={detail?.exercise ?? null} index={detail?.index ?? 0} count={detail?.count ?? 0} bind:open={detailOpen} />
{/if}
