// Run with `node supabase/tests/rls.test.mjs` while the local stack is up.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';
import { primaryKeys, tableNames } from '../../src/lib/types.ts';
import { admin, client, freshUser, login, totp } from './local.mjs';

const password = randomUUID();
const a = await freshUser('rls-a@example.com', password), b = await freshUser('rls-b@example.com', password);
const anon = client();

function payload(user_id) {
	const id = Object.fromEntries(['place', 'section', 'activity', 'book', 'class', 'student', 'assignment', 'exercise', 'plan', 'workout', 'session'].map((name) => [name, randomUUID()]));
	const date = '2027-01-04', row = (values) => [{ user_id, ...values }];
	return {
		profiles: row({ timezone: 'Asia/Vientiane', timezone_label: 'Vientiane' }),
		nutrition_content: row({ plates: [{ title: 'Lunch', parts: [] }], food_groups: [], nutrition: [{ title: 'Rules', items: ['One'] }] }),
		holidays: row({ date, name: 'Holiday' }), maid_days: row({ date }),
		places: row({ id: id.place, slug: 'gym', name: 'Gym' }), sections: row({ id: id.section, slug: 'phase-day', title: 'Day', position: 0 }),
		activities: row({ id: id.activity, section_id: id.section, place_id: id.place, slug: 'activity-gym', title: 'Gym', start_time: '17:00:00', end_time: '18:00:00', days: [1, 3], icon: 'dumbbell', color: 'amber', note: null, time_label: null, optional: false, show_end: true, training: false, class_days_only: false, now_only: false, position: 0 }),
		activity_closures: row({ activity_id: id.activity, date }), books: row({ id: id.book, title: 'Book', file_path: 'books/a.pdf', audio: [{ title: 'CD', tracks: [{ file: 'books/1.mp3' }] }] }),
		classes: row({ id: id.class, activity_id: id.activity, book_id: id.book, name: 'Level 1', room: '1', days: [1], start_date: date, final_exam_date: null, position: 0 }),
		class_lessons: row({ id: randomUUID(), class_id: id.class, date, title: 'Unit 1' }), students: row({ id: id.student, class_id: id.class, name: 'Ann', position: 0 }),
		assignments: row({ id: id.assignment, class_id: id.class, title: 'Quiz', date: null, position: 0 }), marks: row({ assignment_id: id.assignment, student_id: id.student, mark: '✓' }),
		exercises: row({ id: id.exercise, name: "Farmer's Carry" }), workout_plans: row({ id: id.plan, activity_id: id.activity, title: 'Week 1', start_date: date, end_date: null, notes: ['a, "b"', '{c}'] }),
		plan_workouts: row({ id: id.workout, plan_id: id.plan, weekday: 1, name: 'Push', icon: null, warmup: null, duration: null, priority: null, optional: false }),
		plan_exercises: row({ id: randomUUID(), workout_id: id.workout, exercise_id: id.exercise, position: 0, load: '12.5 kg/side', change: null, sets: '3 × 8', rest: null, transition: null, tip: null }),
		workout_sessions: row({ id: id.session, date, note: 'Good' }), exercise_logs: row({ id: randomUUID(), session_id: id.session, exercise_id: id.exercise, load: 'Setting 60', reps: '8', effort: 'easy', note: null }),
		load_targets: row({ date, exercise_id: id.exercise, load: '15 kg' }), daily_checks: row({ date, weight_kg: 80.5, food: true, screens: false }), activity_completions: row({ activity_id: id.activity, date })
	};
}
const strip = ({ load_value, load_unit, ...row }) => row;
async function everything(db) {
	const tables = {};
	for (const name of tableNames) {
		const { data, error } = await db.from(name).select('*');
		assert.equal(error, null, `${name}: ${error?.message}`);
		tables[name] = data.map(strip);
	}
	return tables;
}
const match = (query, table, row) => primaryKeys[table].reduce((q, column) => q.eq(column, row[column]), query);
const rowsA = payload(a.id), rowsB = payload(b.id);
const file = (user, name) => `${user.id}/books/${name}`;

test('a full backup goes in and comes out the same', async () => {
	assert.equal(tableNames.length, 23);
	for (const [user, rows] of [[a, rowsA], [b, rowsB]]) {
		const { error } = await user.db.rpc('restore_backup', { payload: rows });
		assert.equal(error, null, error?.message);
		assert.deepEqual(await everything(user.db), rows);
		// Again, over existing data.
		assert.equal((await user.db.rpc('restore_backup', { payload: await everything(user.db) })).error, null);
		assert.deepEqual(await everything(user.db), rows);
	}
	const { data } = await a.db.from('exercise_logs').select('load_value, load_unit').single();
	assert.deepEqual(data, { load_value: 60, load_unit: 'setting' });
	assert.deepEqual((await a.db.from('plan_exercises').select('load_value, load_unit').single()).data, { load_value: 12.5, load_unit: 'kg/side' });
});
test('a restore ignores the owner written in the file', async () => {
	const forged = { ...rowsA, holidays: [{ user_id: b.id, date: '2027-05-05', name: 'Forged' }] };
	assert.equal((await a.db.rpc('restore_backup', { payload: forged })).error, null);
	assert.deepEqual((await b.db.from('holidays').select('name')).data, [{ name: 'Holiday' }]);
	assert.equal((await a.db.rpc('restore_backup', { payload: rowsA })).error, null);
});
test('a bad row leaves everything as it was', async () => {
	for (const bad of [{ activity_completions: [{ activity_id: randomUUID(), date: '2027-01-04' }] }, { daily_checks: [{ date: '2027-01-04', weight_kg: 5, food: true, screens: false }] }]) {
		const { error } = await a.db.rpc('restore_backup', { payload: { ...rowsA, ...bad } });
		assert.ok(error);
		assert.deepEqual(await everything(a.db), rowsA);
	}
	assert.ok((await a.db.rpc('restore_backup', { payload: [] })).error);
	assert.deepEqual(await everything(a.db), rowsA);
});
for (const table of tableNames) test(`${table}: no one else's rows`, async () => {
	const theirs = rowsB[table][0];
	const seen = await match(a.db.from(table).select('*'), table, theirs);
	assert.deepEqual([seen.error, seen.data], [null, []]);
	const column = Object.keys(theirs).find((name) => name !== 'user_id' && !primaryKeys[table].includes(name)) ?? 'date';
	const value = 'user_id' in theirs && column in theirs ? theirs[column] : null;
	if (column in theirs) {
		const changed = await match(a.db.from(table).update({ [column]: value }), table, theirs).select();
		assert.deepEqual([changed.error, changed.data], [null, []]);
	}
	const removed = await match(a.db.from(table).delete(), table, theirs).select();
	assert.deepEqual([removed.error, removed.data], [null, []]);
	// Neither writing over their row, nor adding one in their name, nor giving one away.
	assert.equal((await a.db.from(table).upsert(theirs, { onConflict: primaryKeys[table].join(',') })).error?.code, '42501');
	assert.equal((await a.db.from(table).insert({ ...theirs, ...('id' in theirs && { id: randomUUID() }) })).error?.code, '42501');
	assert.equal((await match(a.db.from(table).update({ user_id: b.id }), table, rowsA[table][0])).error?.code, '42501');
	assert.deepEqual((await match(b.db.from(table).select('*'), table, theirs)).data.map(strip), [theirs]);
	for (const answer of [await anon.from(table).select('*'), await anon.from(table).insert(theirs), await match(anon.from(table).delete(), table, theirs)]) assert.equal(answer.error?.code, '42501');
});
test('the restore is closed to visitors', async () => {
	assert.ok((await anon.rpc('restore_backup', { payload: rowsA })).error);
	assert.deepEqual(await everything(a.db), rowsA);
});
test("files: only the owner's folder, spaces included", async () => {
	const name = "two words & (more), it's.pdf", body = new Blob(['%PDF-1.4 test'], { type: 'application/pdf' });
	for (const user of [a, b]) {
		const { error } = await user.db.storage.from('books').upload(file(user, name), body, { upsert: true });
		assert.equal(error, null, error?.message);
	}
	const { data: listed } = await a.db.storage.from('books').list(`${a.id}/books`);
	assert.deepEqual(listed.map((entry) => [entry.name, entry.metadata.size]), [[name, body.size]]);
	const { data: signed } = await a.db.storage.from('books').createSignedUrl(file(a, name), 60);
	assert.equal(await (await fetch(signed.signedUrl)).text(), '%PDF-1.4 test');
	for (const db of [a.db, anon]) {
		const books = db.storage.from('books');
		assert.deepEqual((await books.list(`${b.id}/books`)).data ?? [], []);
		assert.ok((await books.download(file(b, name))).error);
		assert.ok((await books.createSignedUrl(file(b, name), 60)).error);
		assert.ok((await books.upload(file(b, 'new.pdf'), body)).error);
		assert.ok((await books.upload(file(b, name), body, { upsert: true })).error);
		assert.deepEqual((await books.remove([file(b, name)])).data ?? [], []);
	}
	assert.ok((await a.db.storage.from('books').move(file(a, name), file(b, 'moved.pdf'))).error);
	assert.equal((await b.db.storage.from('books').download(file(b, name))).error, null);
	assert.ok(!(await fetch(anon.storage.from('books').getPublicUrl(file(a, name)).data.publicUrl)).ok);
});
test('after two-factor setup, a password alone reads and writes nothing', async () => {
	const { data: factor, error } = await a.db.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'test' });
	assert.equal(error, null, error?.message);
	// Not confirmed yet: nothing changes.
	assert.equal((await a.db.from('places').select('id')).data.length, 1);
	const confirmed = await a.db.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(factor.totp.secret) });
	assert.equal(confirmed.error, null, confirmed.error?.message);
	const half = await login('rls-a@example.com', password);
	for (const table of tableNames) {
		assert.deepEqual((await half.from(table).select('*')).data, [], table);
		assert.equal((await half.from(table).upsert(rowsA[table][0], { onConflict: primaryKeys[table].join(',') })).error?.code, '42501', table);
	}
	assert.ok((await half.rpc('restore_backup', { payload: rowsA })).error);
	assert.deepEqual((await half.storage.from('books').list(`${a.id}/books`)).data ?? [], []);
	// The full login still works, and so does a password login once its code is entered.
	assert.deepEqual(await everything(a.db), rowsA);
	const next = await half.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(factor.totp.secret, Date.now() + 30_000) });
	assert.equal(next.error, null, next.error?.message);
	assert.deepEqual(await everything(half), rowsA);
	assert.equal((await half.rpc('restore_backup', { payload: rowsA })).error, null);
});
after(async () => {
	for (const user of [a, b]) {
		const { data } = await admin.storage.from('books').list(`${user.id}/books`);
		if (data?.length) await admin.storage.from('books').remove(data.map((entry) => file(user, entry.name)));
		await admin.auth.admin.deleteUser(user.id);
	}
});
