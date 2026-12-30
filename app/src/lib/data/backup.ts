import { primaryKeys, tableNames, type Tables } from '#lib/types.ts';
import { fetchTables } from './remote.ts';
import { store } from './store.svelte.ts';
import { supabase } from './supabase.ts';
import { emptyTables, type Row } from './tables.ts';

const format = 'maxon-agenda-backup';

export function backupText(tables: Tables, at = new Date()): string {
	return JSON.stringify({ format, version: 1, exportedAt: at.toISOString(), tables }, null, '\t');
}
// From the server, so changes from every device are in it. Offline, or with changes still waiting, this device's copy.
export async function exportBackup(): Promise<{ text: string; from: 'server' | 'device' }> {
	await store.flush();
	if (!store.sync.pending) try { return { text: backupText(await fetchTables()), from: 'server' }; } catch { /* use the copy below */ }
	if (!store.ready) throw new Error("Can't reach the server, and this device has no copy yet.");
	return { text: backupText(store.tables), from: 'device' };
}
export function readBackup(text: string): Tables {
	let data: { format?: string; version?: number; tables?: Record<string, unknown> };
	try { data = JSON.parse(text); } catch { throw new Error('This file is not a backup from this app.'); }
	if (data?.format !== format || !data.tables || typeof data.tables !== 'object') throw new Error('This file is not a backup from this app.');
	if (data.version !== 1) throw new Error('This backup is from a newer version of the app.');
	// A missing table would be emptied, so an incomplete file is refused.
	for (const name of tableNames) {
		const rows = data.tables[name];
		if (!Array.isArray(rows) || rows.some((row) => !row || typeof row !== 'object' || primaryKeys[name].some((column) => !(row as Row)[column]))) throw new Error(`This backup is damaged: "${name}" is missing or incomplete.`);
	}
	return Object.assign(emptyTables(), Object.fromEntries(tableNames.map((name) => [name, data.tables![name]])));
}
// Replaces everything in the account, all or nothing.
export async function restoreTables(tables: Tables): Promise<void> {
	await store.flush();
	// Sent later, these would be written over the restored data.
	if (store.sync.pending) throw new Error('Some changes on this device have not synced yet. Sync or discard them first.');
	const { error, status } = await supabase.rpc('restore_backup', { payload: tables });
	if (error) throw new Error(status ? `Nothing was changed. The server said: ${error.message}` : "Can't reach the server. Check your connection, then look at your schedule before trying again.");
	await store.reload();
}
export function download(text: string, filename: string, type = 'application/json') {
	const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	document.body.append(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}
