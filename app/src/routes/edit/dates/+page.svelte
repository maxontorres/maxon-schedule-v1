<script lang="ts">
	import { untrack } from 'svelte';
	import DateRows, { type DateRow } from '#lib/components/edit/DateRows.svelte';
	import EditForm from '#lib/components/edit/EditForm.svelte';
	import { saveDates } from '#lib/components/edit/ops.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { formatClassDate, isIso } from '#lib/domain/dates.ts';

	const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);
	const draft = $state(untrack(() => ({
		holidays: [...store.tables.holidays].sort(byDate).map(({ date, name }): DateRow => ({ id: date, date, name })),
		maid: [...store.tables.maid_days].sort(byDate).map(({ date }): DateRow => ({ id: date, date, name: '' }))
	})));

	function check() {
		const dates = draft.holidays.map((holiday) => holiday.date).filter(Boolean);
		return [...new Set(dates.filter((date, index) => dates.indexOf(date) !== index))]
			.map((date) => `Two holidays are on ${isIso(date) ? formatClassDate(date) : date}. Keep one.`);
	}
	const save = () => store.commit(saveDates(store.tables, draft.holidays, draft.maid.map((row) => row.date)));
</script>

<EditForm title="Holidays and maid days" back="/edit" {draft} {check} {save}>
	<DateRows bind:rows={draft.maid} legend="Maid days" addLabel="Add a maid day" />
	<DateRows bind:rows={draft.holidays} legend="Holidays" hint="A holiday is only a label. To take an activity off that day, add the date to its closed dates." nameLabel="Holiday name" addLabel="Add a holiday" />
</EditForm>
