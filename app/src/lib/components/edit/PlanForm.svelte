<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { exerciseFor, newId } from '#lib/data/actions.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { formatClassDate, isIso, weekdayOf } from '#lib/domain/dates.ts';
	import { planErrors, planOverlap } from '#lib/domain/validate.ts';
	import type { ActivityRow } from '#lib/types.ts';
	import EditForm from './EditForm.svelte';
	import { allDays, dayName } from './labels.ts';
	import { clashingPlan, deletePlan, newExercise, newWorkout, savePlan, type PlanDraft, type WorkoutDraft } from './ops.ts';

	let { plan, activity, isNew = false, copiedFrom = '' }: { plan: PlanDraft; activity: ActivityRow; isNew?: boolean; copiedFrom?: string } = $props();

	const draft = $state(untrack(() => plan));
	const icons: Record<string, string> = { flex: 'Arms', squat: 'Legs and core', press: 'Chest and shoulders', pulldown: 'Back and biceps' };
	const days = $derived(allDays.map((day) => ({ day, workout: draft.workouts.find((item) => item.weekday === day) }))
		.filter(({ day, workout }) => workout || activity.days.includes(day)));
	const names = $derived(store.tables.exercises.map((row) => row.name).sort((a, b) => a.localeCompare(b)));
	const listId = $props.id();
	let dayList: HTMLElement;

	// Raw rows, not store.routine: that one fills in the end date of an open plan.
	const others = () => store.tables.workout_plans.flatMap((row) =>
		row.activity_id === draft.activity_id && row.id !== draft.id && row.start_date ? [{ id: row.id, title: row.title, startDate: row.start_date, endDate: row.end_date }] : []);

	function check(): string[] {
		const errors: string[] = [];
		if (draft.dated) {
			const range = { id: draft.id, title: draft.title, startDate: draft.start_date, endDate: draft.end_date || null };
			const clash = isIso(draft.start_date) ? clashingPlan(range, others(), planOverlap) : undefined;
			if (isNew && isIso(draft.start_date) && weekdayOf(draft.start_date) !== 1) errors.push('Start the plan on a Monday.');
			// The clash message below names the other plan, so the general one is left out.
			errors.push(...planErrors({
				...range, exercises: draft.workouts.flatMap((workout) => workout.exercises),
				workoutDays: draft.workouts.map((workout) => workout.weekday), activityDays: activity.days
			}, clash ? [] : others()));
			if (clash) errors.push(`These dates overlap the plan "${clash.title}" (${clash.endDate ? `${formatClassDate(clash.startDate)} to ${formatClassDate(clash.endDate)}` : `starts ${formatClassDate(clash.startDate)}`}). Choose other dates.`);
		}
		for (const workout of draft.workouts) {
			const day = dayName(workout.weekday), used = workout.exercises.map((exercise) => exercise.name.trim().toLowerCase());
			if (!workout.exercises.length) errors.push(`Add an exercise on ${day}, or remove that workout.`);
			for (const name of new Set(used.filter((name, index) => name && used.indexOf(name) !== index)))
				errors.push(`${workout.exercises[used.indexOf(name)].name.trim()} is on ${day} twice. The log keeps one entry per exercise each day.`);
		}
		return errors;
	}
	const save = () => store.commit(savePlan(store.tables, $state.snapshot(draft), (name) => exerciseFor(name).id));
	const remove = untrack(() => (isNew || !plan.dated ? undefined : {
		what: plan.title, loss: plan.workouts.length ? `its ${plan.workouts.length === 1 ? 'workout' : `${plan.workouts.length} workouts`}` : '',
		keeps: 'Your workout log stays.', run: () => store.commit(deletePlan(store.tables, draft.id))
	}));

	async function addExercise(workout: WorkoutDraft) {
		const exercise = newExercise(newId);
		workout.exercises.push(exercise);
		await tick();
		dayList.querySelector<HTMLInputElement>(`[data-exercise="${exercise.id}"] input`)?.focus();
	}
	async function move(workout: WorkoutDraft, from: number, by: -1 | 1, button: HTMLButtonElement) {
		workout.exercises.splice(from + by, 0, ...workout.exercises.splice(from, 1));
		await tick();
		(button.disabled ? button.parentElement?.querySelector<HTMLButtonElement>('button:not(:disabled)') : button)?.focus();
	}
</script>

<EditForm title={isNew ? 'New plan' : draft.dated ? plan.title : 'Undated routine'} back="/edit/workouts" backLabel="Workouts" {draft} {check} {save} {remove}>
	{#if copiedFrom}<p class="edit-hint">Copied from "{copiedFrom}". Load changes and plan notes start empty. Nothing is saved until you press Save.</p>{/if}
	<label>Title <input class="student-input" type="text" bind:value={draft.title} required /></label>
	{#if draft.dated}
		<div class="edit-pair">
			<label>{isNew ? 'Starts on Monday' : 'Start date'} <input class="student-input" type="date" bind:value={draft.start_date} required /></label>
			<label>End date <input class="student-input" type="date" min={draft.start_date || undefined} bind:value={draft.end_date} /></label>
		</div>
		<p class="edit-hint">Without an end date, the plan runs every week until the next one starts.</p>
	{:else}
		<p class="edit-hint">Shown for dates before the first dated plan.</p>
	{/if}
	<label>Notes, one per line <textarea class="student-input" rows="3" bind:value={draft.notes}></textarea></label>
	<p class="edit-hint">Changing an exercise's name swaps the exercise in this plan. Your old logs keep the old one.</p>

	<datalist id={listId}>{#each names as name (name)}<option value={name}></option>{/each}</datalist>
	<div class="plan-days" bind:this={dayList}>
		{#each days as { day, workout } (day)}
			{#if workout}
				<details class="plan-day">
					<summary>{dayName(day)}<small>{workout.name || 'No name yet'} · {workout.exercises.length} {workout.exercises.length === 1 ? 'exercise' : 'exercises'}</small></summary>
					{#if !activity.days.includes(day)}<p class="edit-alert">{activity.title} does not run on {dayName(day)}. Remove this workout.</p>{/if}
					<label>Workout name <input class="student-input" type="text" bind:value={workout.name} required /></label>
					<label>Muscle picture
						<select class="student-input" bind:value={workout.icon}>
							<option value="">None</option>
							{#each Object.entries(icons) as [value, label] (value)}<option {value}>{label}</option>{/each}
							{#if workout.icon && !icons[workout.icon]}<option value={workout.icon}>{workout.icon}</option>{/if}
						</select>
					</label>
					<div class="edit-pair">
						<label>Warm-up <input class="student-input" type="text" bind:value={workout.warmup} /></label>
						<label>Duration <input class="student-input" type="text" bind:value={workout.duration} /></label>
					</div>
					<label>Priority <textarea class="student-input" rows="2" bind:value={workout.priority}></textarea></label>
					<label class="edit-check"><input type="checkbox" bind:checked={workout.optional} />Optional</label>
					{#each workout.exercises as exercise, index (exercise.id)}
						<fieldset class="exercise" data-exercise={exercise.id}>
							<legend>Exercise {index + 1}</legend>
							<label>Name <input class="student-input" type="text" list={listId} autocomplete="off" bind:value={exercise.name} required /></label>
							<div class="edit-pair">
								<label>Load <input class="student-input" type="text" bind:value={exercise.load} /></label>
								<label>Sets × reps <input class="student-input" type="text" bind:value={exercise.sets} /></label>
							</div>
							<details class="more">
								<summary>Rest, change and tip</summary>
								<div class="edit-pair">
									<label>Rest between sets <input class="student-input" type="text" bind:value={exercise.rest} /></label>
									<label>Rest before next <input class="student-input" type="text" bind:value={exercise.transition} /></label>
								</div>
								<label>Load change <input class="student-input" type="text" placeholder="+2 kg" bind:value={exercise.change} /></label>
								<label>Tip <textarea class="student-input" rows="2" bind:value={exercise.tip}></textarea></label>
							</details>
							<div class="edit-buttons">
								<button class="text-button" type="button" disabled={index === 0} aria-label="Move {exercise.name || 'exercise'} up" onclick={(event) => move(workout, index, -1, event.currentTarget)}>↑</button>
								<button class="text-button" type="button" disabled={index === workout.exercises.length - 1} aria-label="Move {exercise.name || 'exercise'} down" onclick={(event) => move(workout, index, 1, event.currentTarget)}>↓</button>
								<button class="text-button" type="button" aria-label="Remove {exercise.name || 'exercise'}" onclick={() => workout.exercises.splice(index, 1)}>Remove</button>
							</div>
						</fieldset>
					{/each}
					<div class="edit-buttons">
						<button class="text-button" type="button" onclick={() => addExercise(workout)}>Add an exercise</button>
						<button class="text-button" type="button" onclick={() => (draft.workouts = draft.workouts.filter((item) => item.id !== workout.id))}>Remove {dayName(day)}'s workout</button>
					</div>
				</details>
			{:else}
				<button class="text-button" type="button" onclick={() => draft.workouts.push(newWorkout(day, newId))}>Add a workout on {dayName(day)}</button>
			{/if}
		{/each}
	</div>
</EditForm>

<style>
	.plan-days { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin-top: 16px; }
	.plan-day { padding: 0 12px; box-shadow: var(--sunken); }
	.plan-day[open] { padding-bottom: 12px; }
	.plan-day > summary { min-height: 52px; padding: 8px 0; font-weight: 700; cursor: pointer; }
	.plan-day > summary small { display: block; padding-left: 16px; font-weight: 400; color: var(--muted); }
	.plan-day .exercise { padding: 4px 12px 12px; box-shadow: var(--raised); }
	.more > summary { min-height: 44px; padding: 10px 0; font-size: 14px; cursor: pointer; }
</style>
