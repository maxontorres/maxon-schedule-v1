<script lang="ts">
	import { tick } from 'svelte';
	import Modal from '#lib/components/Modal.svelte';
	import { newId, saveRoster } from '#lib/data/actions.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { formatClassDate, isIso } from '#lib/domain/dates.ts';
	import { allActivities } from '#lib/domain/schedule.ts';
	import type { Assignment, Course, Student } from '#lib/types.ts';
	import { view } from '#lib/ui.svelte.ts';

	let open = $state(false), editing = $state(false);
	let shown = $state.raw<Course | null>(null);
	// Follow the store, so a save or a sync shows up while the window is open.
	const course = $derived(shown && store.routine
		? allActivities(store.routine).flatMap((activity) => activity.classes ?? []).find((entry) => entry.id === shown!.id) ?? shown : shown);
	let draft = $state<{ students: Student[]; assignments: Assignment[] }>({ students: [], assignments: [] });
	const students = $derived(editing ? draft.students : course?.students ?? []);
	const assignments = $derived(editing ? draft.assignments : course?.assignments ?? []);
	const count = $derived(course?.students.length ?? 0);

	let note = $state(''), error = $state(''), saved = $state(false);
	const offline = $derived(store.sync.state !== 'synced');
	const status = $derived(error || (saved ? (offline ? "Saved on this device. It will sync when you're online." : 'Saved.') : note));
	let newTitle = $state(''), newDate = $state(''), invalid = $state<'title' | 'date' | ''>('');
	let titleField = $state<HTMLInputElement>(), dateField = $state<HTMLInputElement>(), rows: HTMLElement;

	function reset() { note = error = invalid = ''; saved = false; }
	export function show(next: Course) {
		shown = next;
		editing = false;
		reset();
		open = true;
	}
	function edit() {
		if (!course) return;
		draft = { students: course.students.map((student) => ({ ...student })), assignments: course.assignments.map((assignment) => ({ ...assignment, marks: { ...assignment.marks } })) };
		newTitle = '';
		newDate = view.displayedDay;
		reset();
		note = 'Click Save changes to keep your edits.';
		editing = true;
	}
	function cancel() { editing = false; reset(); }
	function save() {
		if (!course) return;
		const roster = $state.snapshot(draft);
		for (const student of roster.students) student.name = student.name.trim();
		const names = roster.students.map((student) => student.name);
		if (names.some((name) => !name) || new Set(names).size !== names.length) {
			reset();
			note = 'Each student needs a different, nonempty name.';
			return;
		}
		for (const assignment of roster.assignments) assignment.marks = Object.fromEntries(Object.entries(assignment.marks).filter(([, mark]) => mark));
		try { saveRoster(course.id, roster); } catch {
			reset();
			note = 'Could not save. Your edits are still here. Please try again.';
			return;
		}
		cancel();
		saved = true;
	}
	// Errors show as a red warning and outline the field to fix; typing clears them.
	function fail(field: 'title' | 'date', message: string) {
		error = message;
		invalid = field;
		(field === 'title' ? titleField : dateField)?.focus();
	}
	function clearError() { error = invalid = ''; }
	async function addActivity() {
		const title = newTitle.trim();
		if (!title) { fail('title', 'Activity name is required. Type it in the highlighted box, then click Add activity.'); return; }
		if (!isIso(newDate)) { fail('date', 'Choose a valid date for the activity.'); return; }
		draft.assignments.push({ id: newId(), title, date: newDate, marks: {} });
		newTitle = '';
		newDate = view.displayedDay;
		clearError();
		note = `Added “${title}”. Type the scores, then click Save changes to keep it.`;
		await tick();
		// Jump to the new column so it is visible even when the table scrolls sideways.
		const firstScore = rows.querySelector<HTMLInputElement>('tr td:last-child input');
		firstScore?.scrollIntoView({ block: 'nearest', inline: 'end' });
		firstScore?.focus();
	}
	// Enter in the name or date box adds the activity.
	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Enter') { event.preventDefault(); addActivity(); }
	}
</script>

<Modal id="students-dialog" class="students-dialog" title={course ? (course.room ? `${course.name} · Room ${course.room}` : course.name) : 'Students'} bind:open>
	<div class="students-body">
		<p id="students-summary" class="workout-eyebrow">{count} {count === 1 ? 'student' : 'students'} · {assignments.length} {assignments.length === 1 ? 'activity' : 'activities'}</p>
		<div id="students-tools" class="students-tools">
			{#if editing}
				<button class="text-button" type="button" onclick={save}>Save changes</button>
				<button class="text-button" type="button" onclick={() => draft.students.push({ id: newId(), name: '' })}>Add student</button>
				<input class={['student-input', invalid === 'title' && 'is-invalid']} type="text" placeholder="Activity name" aria-label="New activity title" aria-invalid={invalid === 'title' || undefined} bind:value={newTitle} bind:this={titleField} oninput={clearError} {onkeydown} />
				<input class={['student-input', invalid === 'date' && 'is-invalid']} type="date" aria-label="New activity date" aria-invalid={invalid === 'date' || undefined} bind:value={newDate} bind:this={dateField} oninput={clearError} {onkeydown} />
				<button class="text-button" type="button" onclick={addActivity}>Add activity</button>
				<button class="text-button" type="button" onclick={cancel}>Cancel</button>
			{:else}
				<button class="text-button" type="button" onclick={edit}>Edit names & scores</button>
			{/if}
		</div>
		<p id="students-save-status" class={['students-save-status', error && 'is-error']} role="status">{status}</p>
		<div class="students-table">
			<table>
				<thead id="students-head">
					<tr>
						<th class="num">#</th><th class="student">Student</th>
						{#each assignments as assignment (assignment.id)}<th class="activity" scope="col">{assignment.title}{#if assignment.date}<small>{formatClassDate(assignment.date)}</small>{/if}</th>{/each}
					</tr>
				</thead>
				<tbody id="students-rows" bind:this={rows}>
					{#each students as student, index (student.id)}
						<tr>
							<td class="num">{index + 1}</td>
							<th class="student" scope="row">{#if editing}<input class="student-input" type="text" aria-label="Student {index + 1} name" bind:value={student.name} />{:else}{student.name}{/if}</th>
							{#each assignments as assignment (assignment.id)}
								{const mark = $derived(assignment.marks[student.id])}
								<td class={['mark', !mark && 'is-empty']}>{#if editing}<input class="student-input" type="text" aria-label="Student {index + 1}: {assignment.title}" value={mark ?? ''} oninput={(event) => { assignment.marks[student.id] = event.currentTarget.value; }} />{:else}{mark || '—'}{/if}</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p id="students-empty" class="students-empty" hidden={assignments.length > 0}>No activities or homework yet.</p>
	</div>
</Modal>
