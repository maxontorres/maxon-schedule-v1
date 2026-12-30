import { primaryKeys, tableNames, type Op, type TableName, type Tables } from '#lib/types.ts';

export type Row = Record<string, unknown>;
export const emptyTables = (): Tables => Object.fromEntries(tableNames.map((name) => [name, []])) as unknown as Tables;
export const rowKey = (table: TableName, row: object) => primaryKeys[table].map((column) => (row as Row)[column]).join('|');

// What the database does to other tables when a row goes: remove the rows that point to it, or clear the pointer.
const children: Partial<Record<TableName, [TableName, string, 'delete' | 'clear'][]>> = {
	sections: [['activities', 'section_id', 'delete']],
	places: [['activities', 'place_id', 'clear']],
	activities: [['activity_closures', 'activity_id', 'delete'], ['classes', 'activity_id', 'delete'], ['workout_plans', 'activity_id', 'delete'], ['activity_completions', 'activity_id', 'delete']],
	books: [['classes', 'book_id', 'clear']],
	classes: [['class_lessons', 'class_id', 'delete'], ['students', 'class_id', 'delete'], ['assignments', 'class_id', 'delete']],
	students: [['marks', 'student_id', 'delete']],
	assignments: [['marks', 'assignment_id', 'delete']],
	workout_plans: [['plan_workouts', 'plan_id', 'delete']],
	plan_workouts: [['plan_exercises', 'workout_id', 'delete']],
	workout_sessions: [['exercise_logs', 'session_id', 'delete']],
	exercises: [['load_targets', 'exercise_id', 'delete']]
};

function remove(tables: Record<string, Row[]>, table: TableName, gone: (row: Row) => boolean) {
	const removed = tables[table].filter(gone);
	if (!removed.length) return;
	tables[table] = tables[table].filter((row) => !gone(row));
	const ids = new Set(removed.map((row) => row.id));
	for (const [child, column, action] of children[table] ?? []) {
		if (action === 'delete') remove(tables, child, (row) => ids.has(row[column]));
		else tables[child] = tables[child].map((row) => (ids.has(row[column]) ? { ...row, [column]: null } : row));
	}
}

// Returns new tables; the ones passed in are not changed. Applying the same op twice gives the same result.
export function applyOps(tables: Tables, ops: Op[]): Tables {
	const next = { ...tables } as unknown as Record<string, Row[]>;
	for (const { table, kind, rows } of ops) {
		const keys = new Map((rows as Row[]).map((row) => [rowKey(table, row), row]));
		if (kind === 'delete') { remove(next, table, (row) => keys.has(rowKey(table, row))); continue; }
		next[table] = next[table].map((row) => {
			const key = rowKey(table, row), changed = keys.get(key);
			keys.delete(key);
			return changed ?? row;
		}).concat([...keys.values()]);
	}
	return next as unknown as Tables;
}
