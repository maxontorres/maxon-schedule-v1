<script lang="ts">
	import { tick } from 'svelte';
	import { afterNavigate, goto, onNavigate } from '$app/navigation';
	import ExerciseDialog from '#lib/components/ExerciseDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import WorkoutIncrease from '#lib/components/WorkoutIncrease.svelte';
	import { saveSession, setExerciseLog, setTarget } from '#lib/data/actions.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { exerciseArt, muscleGroupArt } from '#lib/domain/art.ts';
	import { dayTitle, formatClassDate, formatShortMonthDay, formatWeekTextDate, mondayOf, shiftDay, weekdays } from '#lib/domain/dates.ts';
	import { allActivities, closedOnDate } from '#lib/domain/schedule.ts';
	import { effortLabels, hasGymLog, nextTargetText, planDates, progressWorkout, workoutForDate, type ProgressExercise } from '#lib/domain/workouts.ts';
	import type { Effort, ExerciseEntry, Iso } from '#lib/types.ts';
	import { clock, openWeekText } from '#lib/ui.svelte.ts';
	import { drafts, type LogField } from '../drafts.svelte.ts';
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
			? `${selected.plan.title} · ${planDates(selected.plan)}`
			: selected.status === 'missing'
				? 'No weekly plan supplied for this date. New targets are not carried forward.'
				: 'Reference routine · these targets have no saved training date.';
		return `${selected.workout && closedOnDate(gym, date) ? `${gym.title} closed on this date. ` : ''}${status}`;
	});
	const notes = $derived(
		[workout?.warmup && `Warm-up: ${workout.warmup}`, workout?.duration && `Estimated duration: ${workout.duration}`, workout?.priority, ...(selected?.plan?.notes ?? [])].filter(Boolean)
	);
	const muscleArt = $derived(workout?.icon ? muscleGroupArt[workout.icon] : undefined);
	const total = $derived.by(() => {
		const count = exercises.length;
		const sets = exercises.map((exercise) => parseInt(exercise.sets ?? '', 10));
		const setTotal = sets.every(Number.isFinite) ? ` · ${sets.reduce((sum, value) => sum + value, 0)} working sets` : '';
		return count ? `${count} exercise${count === 1 ? '' : 's'}${setTotal}` : '';
	});
	const emptyText = $derived(
		!selected?.workout
			? 'No gym session scheduled for this date.'
			: selected.status === 'missing'
				? "Send this week's training plan to add its exercises and weights."
				: 'No exercises added for this day yet.'
	);

	// Only show the Load, Sets, Rest and Before next columns when at least one exercise that day fills them in.
	const allColumns = [['load', 'Load'], ['sets', 'Sets × reps'], ['rest', 'Rest'], ['transition', 'Before next']] as const;
	const columns = $derived(allColumns.filter(([key]) => exercises.some((exercise) => exercise[key])));
	const draftColumns: [string, string, LogField][] = [['log-load', 'Done: load', 'load'], ['log-reps', 'Done: reps', 'reps'], ['log-note', 'Note', 'note']];

	// Logging is only for supplied weeks: what was actually done sits beside the targets.
	const loggable = $derived(selected?.status === 'dated' && exercises.length > 0);
	const logged = $derived(loggable && hasGymLog(store.log[date]) ? store.log[date] : undefined);
	const draft = $derived(loggable ? drafts[date] : undefined);
	// Future sessions show the buttons too, switched off until the day comes.
	const early = $derived(loggable && date > clock.today);
	const effortTitle = $derived(early ? `How was it? (opens ${formatClassDate(date)})` : 'How was it?');

	// An error has its own message: the change may not be saved on this device either.
	const savedText = $derived(
		store.sync.state === 'synced' ? 'Saved.' : (store.sync.state === 'error' && store.sync.message) || "Saved on this device. It will sync when you're online."
	);
	// What the last tap did. It belongs to one date, so changing day hides it.
	let result = $state.raw<{ date: Iso; kind: 'saved' | 'removed' | 'failed' } | null>(null);
	let markFailed = $state.raw<{ date: Iso; name: string } | null>(null);
	const outcome = $derived(result?.date === date ? result.kind : null);
	const logStatus = $derived.by(() => {
		if (outcome === 'failed') return 'Could not save. Your entries are still here; allow browser storage and try again.';
		if (draft) return 'Targets are filled in. Change what was different, then click Save log.';
		if (outcome === 'removed') return "Every field was empty, so this session's log was removed.";
		if (outcome === 'saved') return savedText;
		const sessions = Object.values(store.log).filter(hasGymLog).length;
		const all = `${sessions} session${sessions === 1 ? '' : 's'} logged in total.`;
		if (logged) return `${exercises.filter(({ name }) => isFinished(logged.exercises?.[name])).length} of ${exercises.length} exercises done. ${savedText} ${all}`;
		return early ? `This session is on ${formatClassDate(date)}. You can log it on the day. ${all}` : `Not logged yet. ${all}`;
	});

	let title = $state<HTMLElement>();
	let startButton = $state<HTMLButtonElement>();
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
		result = markFailed = null;
		void goto(`/workout/${iso}`, { replace: true, reset: false });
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
		result = markFailed = null;
		try {
			setExerciseLog(date, exercise.name, filled(entry));
		} catch {
			markFailed = { date, name: exercise.name };
		}
	}
	function pickLoad(name: string, load: string | null) {
		result = markFailed = null;
		try {
			setTarget(date, name, load);
			return true;
		} catch {
			return false;
		}
	}

	function openDraft() {
		// A new log starts from the targets; an existing one from what was saved.
		drafts[date] = {
			note: logged?.note ?? '',
			exercises: Object.fromEntries(exercises.map((exercise) => {
				const done = logged?.exercises?.[exercise.name];
				return [exercise.name, logged ? { load: done?.load ?? '', reps: done?.reps ?? '', note: done?.note ?? '' } : { load: exercise.load ?? '', reps: exercise.sets ?? '', note: '' }];
			}))
		};
		result = markFailed = null;
	}
	function editDraft(name: string, field: LogField, value: string) {
		// An exercise that a sync added after the draft was opened has no entry yet.
		(drafts[date].exercises[name] ??= { load: '', reps: '', note: '' })[field] = value;
	}
	async function closeDraft() {
		delete drafts[date];
		await tick();
		startButton?.focus({ preventScroll: true });
	}
	function saveDraft() {
		if (!draft) return;
		const before = store.log[date]?.exercises ?? {};
		// Entries for exercises that are no longer in the plan are not on screen, so they stay as they were.
		const kept: Record<string, ExerciseEntry> = Object.fromEntries(Object.entries(before).filter(([name]) => !draft.exercises[name]));
		for (const [name, values] of Object.entries(draft.exercises)) {
			const entry: ExerciseEntry = { load: values.load.trim(), reps: values.reps.trim(), note: values.note.trim() };
			// The rating stays with a finished exercise, though its text was edited here.
			if (isFinished(entry)) entry.effort = before[name]?.effort;
			const clean = filled(entry);
			if (clean) kept[name] = clean;
		}
		const note = draft.note.trim();
		try {
			saveSession(date, note, kept);
		} catch {
			result = { date, kind: 'failed' };
			return;
		}
		result = { date, kind: note || Object.keys(kept).length ? 'saved' : 'removed' };
		void closeDraft();
	}
</script>

{#if gym && selected}
	<main id="workout-page" class="workout-page" aria-labelledby="workout-title">
		<header class="workout-page-header">
			<button id="workout-back" class="workout-close" type="button" onclick={back}>← Back to schedule</button><span>Maxon Agenda / Gym</span>
		</header>
		<section class="workout-intro">
			<p class="workout-eyebrow">Training plan</p>
			<h1 id="workout-title" tabindex="-1" bind:this={title}>{dayTitle(selected.day)} workout</h1>
			<div id="workout-days" class="workout-days" role="group" aria-label="Training days this week">
				{#each dayButtons as { day, iso } (day)}
					<button class="text-button" type="button" value={day} aria-label={formatWeekTextDate(iso)} aria-pressed={iso === date} onclick={() => chooseDay(iso)}>
						<span>{dayTitle(day).slice(0, 3)}</span><strong>{formatShortMonthDay(iso)}</strong>
					</button>
				{/each}
			</div>
			<h2 id="workout-muscle">
				{#if muscleArt}
					<span class="icon icon--art workout-muscle-map"><img src={muscleArt.src} alt={muscleArt.alt} width="384" height="384" /></span>
				{:else}
					<Icon activity={gym} icon={workout?.icon} />
				{/if}
				{workout ? workout.muscleGroup || 'Muscle group not set' : 'No gym session'}{workout?.optional ? ' (optional)' : ''}
			</h2>
			<p id="workout-total" class="workout-total">{total}</p>
			<p id="workout-duration" class="workout-duration">{workout?.duration ?? ''}</p>
			<p id="workout-plan-status" class="workout-plan-status" role="status">{planStatus}</p>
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
			<div id="workout-table" class="workout-table" hidden={!exercises.length}>
				<table>
					<thead id="workout-head">
						<tr>
							<th class="num">#</th>
							<th class="illustration">Image</th>
							<th class="name">Exercise</th>
							{#each columns as [key, label] (key)}<th class={key}>{label}</th>{/each}
							{#if draft}
								{#each draftColumns as [key, label] (key)}<th class={key}>{label}</th>{/each}
							{:else if loggable}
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
										<span class="value">{exercise[key] || '—'}</span>
										{#if key === 'load' && exercise.change}<span class="change">{exercise.change}</span>{/if}
										{#if key === 'load' && exercise.last?.load}<span class="last-load">Last: {exercise.last.load}</span>{/if}
									</td>
								{/each}
								{#if draft}
									{#each draftColumns as [key, label, field] (key)}
										<td class={key} data-label={label}>
											<input
												class="student-input"
												type="text"
												aria-label="{exercise.name}: {label}"
												bind:value={() => draft?.exercises[exercise.name]?.[field] ?? '', (value) => editDraft(exercise.name, field, value)} />
										</td>
									{/each}
								{:else if loggable}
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
			<p id="workout-empty" class="workout-empty" hidden={exercises.length > 0}>{emptyText}</p>
		</section>
		{#if loggable}
			<section id="workout-log" class="workout-log" aria-labelledby="workout-log-title">
				<h2 id="workout-log-title">Session log</h2>
				<p id="workout-log-status" class={['students-save-status', outcome === 'failed' && 'is-error']} role="status">{logStatus}</p>
				<div id="workout-log-note" class="workout-log-note">
					{#if draft}
						<input class="student-input" type="text" aria-label="Session note" placeholder="Session note (how it felt, anything skipped)" bind:value={() => draft?.note ?? '', (value) => (drafts[date].note = value)} />
					{:else if logged?.note}
						<p>{logged.note}</p>
					{/if}
				</div>
				<div id="workout-log-tools" class="students-tools">
					{#if draft}
						<button class="text-button" type="button" onclick={saveDraft}>Save log</button>
						<button class="text-button" type="button" onclick={() => { result = null; void closeDraft(); }}>Cancel</button>
					{:else}
						<button class="text-button" type="button" disabled={early && !logged} bind:this={startButton} onclick={openDraft}>{logged ? 'Edit log' : 'Log this session'}</button>
					{/if}
				</div>
			</section>
		{/if}
	</main>
	<ExerciseDialog exercise={detail?.exercise ?? null} index={detail?.index ?? 0} count={detail?.count ?? 0} bind:open={detailOpen} />
{/if}
