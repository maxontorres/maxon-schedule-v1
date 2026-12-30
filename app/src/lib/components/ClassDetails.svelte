<script lang="ts">
	import Glyph from '#lib/components/Glyph.svelte';
	import { fileError } from '#lib/components/file-error.ts';
	import { openBook } from '#lib/data/books.ts';
	import { formatExamDate, visibleCourses } from '#lib/domain/schedule.ts';
	import type { Activity, Course } from '#lib/types.ts';
	import { clock, view } from '#lib/ui.svelte.ts';

	let { activity, onstudents, onaudio }: { activity: Activity; onstudents: (course: Course) => void; onaudio: (course: Course) => void } = $props();
	const iso = $derived(view.displayedDay);
	const visible = $derived(visibleCourses(activity, iso));
	let failed = $state({ id: '', message: '' });

	async function read(course: Course) {
		failed = { id: '', message: '' };
		try { await openBook(course.book!.file); } catch (error) { failed = { id: course.id, message: fileError(error) }; }
	}
</script>

<div class="class-details">
	{#each visible as course (course.id)}
		{const examDay = $derived(course.finalExamDate === iso)}
		{const tracks = $derived(course.book?.audio.reduce((sum, cd) => sum + cd.tracks.length, 0))}
		<div class="class-card">
			<h4>{course.name}</h4>
			{#if course.startDate > iso}<span class="class-upcoming">Upcoming</span>{/if}
			{#if course.room}<p class="class-room">Room {course.room}</p>{/if}
			{#each course.lessons.filter((lesson) => lesson.date === iso) as lesson (lesson.id)}<p class="class-lesson">Activity: {lesson.title}</p>{/each}
			<p class={['class-final', examDay && 'is-today']}>Final exam: {formatExamDate(course)}{examDay ? (iso === clock.today ? ' · Today' : ' · Exam day') : ''}</p>
			<div class="class-actions">
				{#if course.book?.file}<button type="button" class="class-book" onclick={() => read(course)}><Glyph kind="book" emoji="📖" label="Open book" /></button>{/if}
				{#if tracks}<button type="button" class="class-audio" aria-haspopup="dialog" aria-controls="audio-dialog" onclick={() => onaudio(course)}><Glyph kind="audio" emoji="🎧" label="Audio ({tracks})" /></button>{/if}
				<button type="button" class="class-students" aria-haspopup="dialog" aria-controls="students-dialog" onclick={() => onstudents(course)}><Glyph kind="students" emoji="👥" label="Students ({course.students.length})" /></button>
			</div>
			{#if failed.id === course.id}<span class="effort-error" role="alert">{failed.message}</span>{/if}
		</div>
	{:else}
		<p class="class-empty">{activity.classes?.length ? 'No active classes' : 'Class details not set'}</p>
	{/each}
</div>
