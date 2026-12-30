<script lang="ts">
	import { untrack } from 'svelte';
	import { newId } from '#lib/data/actions.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { courseErrors } from '#lib/domain/validate.ts';
	import type { ClassRow } from '#lib/types.ts';
	import DateRows, { type DateRow } from './DateRows.svelte';
	import DayPicker from './DayPicker.svelte';
	import EditForm from './EditForm.svelte';
	import { whenText } from './labels.ts';
	import { classLoss, deleteClass, isTeaching, saveClass } from './ops.ts';

	let { row, activityId = '' }: { row?: ClassRow; activityId?: string } = $props();

	const blocks = $derived(store.tables.activities.filter((activity) => isTeaching(store.tables, activity)));
	const daysOf = (id: string) => store.tables.activities.find((activity) => activity.id === id)?.days ?? [];

	const draft = $state(untrack(() => {
		const activity_id = row?.activity_id ?? (activityId || blocks[0]?.id || '');
		return {
			id: row?.id ?? newId(), activity_id, book_id: row?.book_id ?? '', name: row?.name ?? '', room: row?.room ?? '',
			days: [...(row?.days ?? daysOf(activity_id))], start_date: row?.start_date ?? '', final_exam_date: row?.final_exam_date ?? '',
			lessons: store.tables.class_lessons.filter((lesson) => lesson.class_id === row?.id).sort((a, b) => a.date.localeCompare(b.date))
				.map(({ id, date, title }): DateRow => ({ id, date, name: title }))
		};
	}));
	const blockDays = $derived(daysOf(draft.activity_id));

	const lessons = () => draft.lessons.filter((lesson) => lesson.date || lesson.name.trim()).map(({ id, date, name }) => ({ id, date, title: name }));
	const check = () => courseErrors({
		name: draft.name, room: draft.room, days: draft.days, startDate: draft.start_date, finalExamDate: draft.final_exam_date, lessons: lessons()
	}, blockDays);
	const save = () => store.commit(saveClass(store.tables, { ...$state.snapshot(draft), lessons: lessons() }));
	const remove = untrack(() => row && {
		what: row.name, loss: classLoss(store.tables, row.id), run: () => store.commit(deleteClass(store.tables, draft.id))
	});
</script>

<EditForm title={row ? row.name : 'New class'} back="/edit/classes" backLabel="Classes" {draft} {check} {save} {remove}>
	<label>Name <input class="student-input" type="text" bind:value={draft.name} required /></label>
	<label>Room <input class="student-input" type="text" bind:value={draft.room} /></label>
	<label>Teaching block
		<select class="student-input" bind:value={() => draft.activity_id, (id) => { draft.activity_id = id; draft.days = [...daysOf(id)]; }} required>
			{#each blocks as activity (activity.id)}<option value={activity.id}>{activity.title} · {whenText(activity)}</option>{/each}
		</select>
	</label>
	<DayPicker bind:days={draft.days} options={blockDays} />
	<div class="edit-pair">
		<label>Start date <input class="student-input" type="date" bind:value={draft.start_date} required /></label>
		<label>Final exam <input class="student-input" type="date" min={draft.start_date || undefined} bind:value={draft.final_exam_date} /></label>
	</div>
	<p class="edit-hint">Leave the final exam empty while you don't know it. It shows as Pending.</p>
	<label>Book
		<select class="student-input" bind:value={draft.book_id}>
			<option value="">No book</option>
			{#each store.tables.books as book (book.id)}<option value={book.id}>{book.title || book.file_path.split('/').at(-1)}</option>{/each}
		</select>
	</label>
	<DateRows bind:rows={draft.lessons} legend="Lessons" nameLabel="Lesson title" addLabel="Add a lesson" />
	<p class="edit-hint">Students and marks are edited from the class card in the schedule.</p>
</EditForm>
