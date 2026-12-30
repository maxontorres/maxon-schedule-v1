import { primaryKeys, tableNames, type Op, type TableName, type Tables } from '#lib/types.ts';
import { supabase } from './supabase.ts';
import { emptyTables, rowKey, type Row } from './tables.ts';

// `retry` is true when trying again later can work: no network, an expired login, or a busy server.
export class SyncError extends Error {
	constructor(message: string, public retry: boolean) { super(message); }
}
type Failure = { status: number; error: { code?: string; message: string } | null };
export function syncError({ status, error }: Failure): SyncError {
	const code = error?.code ?? '';
	const databaseRefused = /^[0-9A-Z]{5}$/.test(code) && !/^(08|40|53|57)/.test(code);
	// Below 400 with an error is a page that is not our server, such as a hotel login.
	const retry = status < 400 || [401, 408, 425, 429].includes(status) || (status >= 500 && !databaseRefused);
	return new SyncError(error?.message || `The server answered ${status}.`, retry);
}

const timeout = () => AbortSignal.timeout(20_000);
const generated = new Set(['load_value', 'load_unit']); // worked out by the database, which refuses them in a write
export const stripGenerated = (row: Row): Row => Object.fromEntries(Object.entries(row).filter(([column]) => !generated.has(column)));

async function fetchTable(table: TableName): Promise<Row[]> {
	const rows: Row[] = [];
	// PostgREST returns at most 1000 rows at a time, whatever is asked for.
	for (;;) {
		let query = supabase.from(table).select('*', { count: 'exact' });
		for (const column of primaryKeys[table]) query = query.order(column);
		const answer = await query.range(rows.length, rows.length + 999).retry(false).abortSignal(timeout());
		if (answer.error) throw syncError(answer);
		rows.push(...answer.data.map(stripGenerated));
		if (!answer.data.length || rows.length >= (answer.count ?? 0)) return rows;
	}
}
export async function fetchTables(): Promise<Tables> {
	const all = await Promise.all(tableNames.map(fetchTable));
	return Object.assign(emptyTables(), Object.fromEntries(tableNames.map((name, index) => [name, all[index]])));
}

const chunks = <T>(rows: T[], size: number) => Array.from({ length: Math.ceil(rows.length / size) }, (_, index) => rows.slice(index * size, (index + 1) * size));

// Sends one change. Returns false when a delete matched fewer rows than it named.
export async function sendOp(op: Op): Promise<boolean> {
	const columns = primaryKeys[op.table];
	// One statement cannot touch the same row twice, so the last version wins.
	const rows = [...new Map((op.rows as Row[]).map((row) => [rowKey(op.table, row), row])).values()];
	if (op.kind === 'upsert') {
		for (const part of chunks(rows, 500)) {
			const answer = await supabase.from(op.table).upsert(part.map(stripGenerated), { onConflict: columns.join(',') }).abortSignal(timeout());
			if (answer.error) throw syncError(answer);
		}
		return true;
	}
	let deleted = 0;
	for (const part of chunks(rows, 50)) {
		const match = part.map((row) => `and(${columns.map((column) => `${column}.eq.${row[column]}`).join(',')})`).join(',');
		const answer = await supabase.from(op.table).delete({ count: 'exact' }).or(match).abortSignal(timeout());
		if (answer.error) throw syncError(answer);
		deleted += answer.count ?? 0;
	}
	return deleted === rows.length;
}
