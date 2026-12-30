import { expect, test } from 'vitest';
import type { Op, Tables } from '#lib/types.ts';
import { applyOps, emptyTables } from './tables.ts';

const start = () => ({
	...emptyTables(), sections: [{ id: 's' }], places: [{ id: 'p' }], activities: [{ id: 'a', section_id: 's', place_id: 'p' }], classes: [{ id: 'c', activity_id: 'a' }],
	students: [{ id: 'x', class_id: 'c' }, { id: 'y', class_id: 'other' }], assignments: [{ id: 'h', class_id: 'c' }], marks: [{ assignment_id: 'h', student_id: 'x', mark: '1' }]
}) as unknown as Tables;

test('upserts by primary key without changing the tables passed in', () => {
	const before = start();
	const ops = [{ table: 'marks', kind: 'upsert', rows: [{ assignment_id: 'h', student_id: 'x', mark: '2' }, { assignment_id: 'h', student_id: 'y', mark: '3' }] }] as Op[];
	const after = applyOps(applyOps(before, ops), ops);
	expect(after.marks.map((row) => row.mark)).toEqual(['2', '3']);
	expect(before.marks).toHaveLength(1);
});
test('deletes what the database would delete too', () => {
	const gone = applyOps(start(), [{ table: 'sections', kind: 'delete', rows: [{ id: 's' }] }]);
	expect([gone.activities, gone.classes, gone.assignments, gone.marks].map((rows) => rows.length)).toEqual([0, 0, 0, 0]);
	expect(gone.students.map((row) => row.id)).toEqual(['y']);
	expect(applyOps(start(), [{ table: 'places', kind: 'delete', rows: [{ id: 'p' }] }]).activities[0].place_id).toBeNull();
});
