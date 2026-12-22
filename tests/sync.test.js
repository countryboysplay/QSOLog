import 'fake-indexeddb/auto';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDB } from '../js/db.js';
import { createQso, updateQso, softDelete, listQsos, getQso } from '../js/qsos.js';
import { getSettings, saveSettings } from '../js/settings.js';
import { exportBackup } from '../js/backupStore.js';
import { SYNC_URL, signIn, signOut, syncOnce, pendingCount } from '../js/sync.js';

// The real app code against the real server, on a free port with a throwaway database.
const dir = mkdtempSync(join(tmpdir(), 'qsolog-'));
const PASSWORD = 'correct horse battery';
const realFetch = globalThis.fetch;
let child, base;

const boot = `
import sys, threading
sys.path.insert(0, 'server')
sys.dont_write_bytecode = True
import server
s = server.make_server(sys.argv[1], '127.0.0.1', 0)
server.set_login(s.db, 'Jon', sys.argv[2])
print(s.server_port, flush=True)
threading.Thread(target=s.serve_forever, daemon=True).start()
for line in sys.stdin:
    if line.strip() == 'wipe':
        with server.lock, s.db:
            s.db.execute('DELETE FROM qsos')
    print('ok', flush=True)
`;
const line = () => new Promise((res, rej) => { child.stdout.once('data', (d) => res(String(d).trim())); child.once('exit', () => rej(new Error('server stopped'))); });

before(async () => {
  child = spawn('python', ['-c', boot, join(dir, 'q.db'), PASSWORD], { stdio: ['pipe', 'pipe', 'inherit'] });
  base = `http://127.0.0.1:${await line()}`;
  globalThis.fetch = (url, o) => realFetch(url.replace(SYNC_URL, base), o);
});
after(async () => {
  const gone = new Promise((r) => child.once('exit', r));
  child.kill(); await gone;
  rmSync(dir, { recursive: true, force: true });
});

let n = 0;
const device = async () => { const db = await openDB(`sync-${++n}`); await signIn(db, 'jon', PASSWORD); return db; };
const calls = async (db) => (await listQsos(db)).map((q) => q.call).sort();
const at = '2026-12-18T15:00:00Z';

test('two devices end up with the same log, edits, deletes and callsign', async () => {
  const a = await openDB('first');
  await createQso(a, { call: 'W1AW', datetimeUtc: at }); // logged before signing in
  await saveSettings(a, { myCall: 'kq4abc' });
  await signIn(a, 'jon', PASSWORD);
  await syncOnce(a);
  assert.equal(await pendingCount(a), 0);

  const b = await device();
  assert.equal(await syncOnce(b), 2); // the contact and the callsign
  assert.deepEqual(await calls(b), ['W1AW']);
  assert.equal((await getSettings(b)).myCall, 'KQ4ABC');
  assert.equal(await syncOnce(b), 0);

  const [q] = await listQsos(b);
  await updateQso(b, q.id, { notes: 'from b' });
  const extra = await createQso(b, { call: 'K4DEL', datetimeUtc: at });
  assert.equal(await pendingCount(b), 2);
  await syncOnce(b); await syncOnce(a);
  assert.equal((await getQso(a, q.id)).notes, 'from b');
  await softDelete(a, extra.id);
  await syncOnce(a); await syncOnce(b);
  assert.deepEqual(await calls(b), ['W1AW']);

  // Both edit offline: the later edit wins everywhere.
  await updateQso(a, q.id, { notes: 'older' });
  await updateQso(b, q.id, { notes: 'newer' });
  await syncOnce(b); await syncOnce(a); await syncOnce(b);
  assert.equal((await getQso(a, q.id)).notes, 'newer');
  assert.equal((await getQso(b, q.id)).notes, 'newer');
  assert.equal(await pendingCount(a), 0);
});

test('an edit beats a version stamped by a clock that runs ahead', async () => {
  const a = await device();
  const q = await createQso(a, { call: 'F1UTURE', datetimeUtc: at });
  await a.put('qsos', { ...q, updatedAt: '2031-01-01T00:00:00.000Z' });
  const e = await updateQso(a, q.id, { notes: 'mine' });
  assert.equal(e.updatedAt, '2031-01-01T00:00:00.001Z');
});

test('large logs go up and come down in pages', async () => {
  const a = await device();
  await a.putMany('qsos', Array.from({ length: 2300 }, (_, i) => ({ id: `big-${i}`, call: 'N0BIG', datetimeUtc: at, updatedAt: at })));
  await syncOnce(a);
  assert.equal(await pendingCount(a), 0);
  const b = await device();
  await syncOnce(b);
  assert.equal((await listQsos(b)).filter((q) => q.call === 'N0BIG').length, 2300);
});

test('a server that lost its data is refilled from a device', async () => {
  const a = await device();
  await syncOnce(a);
  const had = (await listQsos(a)).length;
  child.stdin.write('wipe\n'); await line();
  await syncOnce(a);
  const b = await device();
  await syncOnce(b);
  assert.equal((await listQsos(b)).length, had);
});

test('exports never hold the sign-in key; sign out ends it on the server', async () => {
  const a = await device();
  await createQso(a, { call: 'K1EY', datetimeUtc: at });
  await syncOnce(a);
  const { token } = (await getSettings(a)).sync;
  const file = JSON.stringify(await exportBackup(a));
  assert.ok(!file.includes(token) && !file.includes('synced'));
  const call = (t) => realFetch(`${base}/sync`, { method: 'POST', body: '{}', headers: { authorization: `Bearer ${t}` } }).then((r) => r.status);
  assert.equal(await call(token), 200);
  await signOut(a);
  assert.equal((await getSettings(a)).sync, null);
  for (let i = 0; i < 50 && await call(token) !== 401; i++) await new Promise((r) => setTimeout(r, 20)); // sign out doesn't wait for the server
  assert.equal(await call(token), 401);
  const big = await realFetch(`${base}/sync`, { method: 'POST', body: 'x'.repeat(5e6), headers: { authorization: 'Bearer nope' } });
  assert.equal(big.status, 401);
  assert.equal(await call(''), 401);
});

test('bad requests are refused and wrong passwords run out', async () => {
  const a = await device();
  const { token } = (await getSettings(a)).sync;
  const send = (body) => realFetch(`${base}/sync`, { method: 'POST', body, headers: { authorization: `Bearer ${token}` } }).then((r) => r.status);
  for (const bad of ['nope', '[]', '{"since":-1}', '{"since":true}', '{"qsos":[{"id":"x"}]}', '{"qsos":[{"id":"x","call":"A","datetimeUtc":"b","updatedAt":5}]}', '{"myCall":{"value":1,"at":"x"}}']) assert.equal(await send(bad), 400, bad);
  const db = await openDB('guess');
  await assert.rejects(signIn(db, 'someone', PASSWORD), { status: 401 });
  for (let i = 0; i < 9; i++) await assert.rejects(signIn(db, 'jon', 'wrong'), { status: 401 });
  await assert.rejects(signIn(db, 'jon', PASSWORD), { status: 429 });
});
