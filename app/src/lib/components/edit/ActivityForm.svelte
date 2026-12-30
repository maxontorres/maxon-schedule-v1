<script lang="ts">
	import { untrack } from 'svelte';
	import { newId } from '#lib/data/actions.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { activityErrors } from '#lib/domain/validate.ts';
	import type { ActivityColor, ActivityRow } from '#lib/types.ts';
	import { clock } from '#lib/ui.svelte.ts';
	import DateRows, { type DateRow } from './DateRows.svelte';
	import DayPicker from './DayPicker.svelte';
	import EditForm from './EditForm.svelte';
	import IconPicker from './IconPicker.svelte';
	import { dayName } from './labels.ts';
	import { activityLoss, dayConflicts, deleteActivity, isGym, saveActivity } from './ops.ts';

	let { row, sectionId = '' }: { row?: ActivityRow; sectionId?: string } = $props();

	const colors: ActivityColor[] = ['amber', 'mint', 'blue', 'lavender'];
	const sections = $derived([...store.tables.sections].sort((a, b) => a.position - b.position));
	const places = $derived([...store.tables.places].sort((a, b) => a.name.localeCompare(b.name)));

	const draft = $state(untrack(() => ({
		id: row?.id ?? newId(), section_id: row?.section_id ?? (sectionId || store.tables.sections[0]?.id), place_id: row?.place_id ?? '',
		title: row?.title ?? '', start_time: row?.start_time.slice(0, 5) ?? '', end_time: row?.end_time.slice(0, 5) ?? '',
		days: [...(row?.days ?? [1, 2, 3, 4, 5])], icon: row?.icon ?? 'free', color: row?.color ?? 'amber' as ActivityColor, note: row?.note ?? '',
		optional: row?.optional ?? false, show_end: row?.show_end ?? false, now_only: row?.now_only ?? false,
		training: row?.training ?? false, class_days_only: row?.class_days_only ?? false,
		closures: store.tables.activity_closures.filter((closure) => closure.activity_id === row?.id).map((closure) => closure.date).sort()
			.map((date): DateRow => ({ id: date, date, name: '' }))
	})));

	const check = () => [
		...activityErrors({ ...draft, start: draft.start_time, end: draft.end_time }),
		...dayConflicts(store.tables, draft.id, draft.days, clock.today, dayName)
	];
	function save() {
		const plain = $state.snapshot(draft);
		store.commit(saveActivity(store.tables, { ...plain, closures: plain.closures.map((closure) => closure.date) }));
	}
	const remove = untrack(() => row && {
		what: row.title, loss: activityLoss(store.tables, row.id),
		keeps: isGym(store.tables, row) ? 'Your workout log stays.' : undefined,
		run: () => store.commit(deleteActivity(store.tables, draft.id))
	});
</script>

<EditForm title={row ? row.title : 'New activity'} back="/edit/activities" backLabel="Activities" {draft} {check} {save} {remove}>
	<label>Title <input class="student-input" type="text" bind:value={draft.title} required /></label>
	<label>Section
		<select class="student-input" bind:value={draft.section_id} required>
			{#each sections as section (section.id)}<option value={section.id}>{section.title}</option>{/each}
		</select>
	</label>
	<div class="edit-pair">
		<label>Start <input class="student-input" type="time" bind:value={draft.start_time} required /></label>
		<label>End <input class="student-input" type="time" bind:value={draft.end_time} required /></label>
	</div>
	{#if draft.start_time && draft.end_time && draft.end_time < draft.start_time}<p class="edit-hint">Ends the next day.</p>{/if}
	<DayPicker bind:days={draft.days} />
	<label>Note <textarea class="student-input" rows="3" bind:value={draft.note}></textarea></label>
	<label>Place
		<select class="student-input" bind:value={draft.place_id}>
			<option value="">No place</option>
			{#each places as place (place.id)}<option value={place.id}>{place.name}</option>{/each}
		</select>
	</label>
	<fieldset>
		<legend>Color</legend>
		<div class="edit-days">
			{#each colors as color (color)}
				<label class="edit-check"><input type="radio" name="color" value={color} bind:group={draft.color} /><span class="swatch" style:background="var(--{color})"></span>{color[0].toUpperCase() + color.slice(1)}</label>
			{/each}
		</div>
	</fieldset>
	<IconPicker bind:icon={draft.icon} color={draft.color} activityId={row?.slug} />
	<fieldset>
		<legend>Options</legend>
		<label class="edit-check"><input type="checkbox" bind:checked={draft.optional} />Optional</label>
		<label class="edit-check"><input type="checkbox" bind:checked={draft.show_end} />Show the end time</label>
		<label class="edit-check"><input type="checkbox" bind:checked={draft.now_only} />Show only in the Now card</label>
		<label class="edit-check"><input type="checkbox" bind:checked={draft.training} />Mark done button</label>
		<label class="edit-check"><input type="checkbox" bind:checked={draft.class_days_only} />Show only on days with a running class</label>
	</fieldset>
	<DateRows bind:rows={draft.closures} legend="Closed dates" hint="One-off days when this is off." addLabel="Add a closed date" />
</EditForm>

<style>
	.swatch { width: 16px; height: 16px; box-shadow: var(--tile); }
</style>
