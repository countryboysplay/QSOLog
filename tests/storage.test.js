import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDB } from '../js/db.js';
import { createQso, updateQso, softDelete, restore, listQsos, workedBefore, getQso } from '../js/qsos.js';
import { getSettings, saveSettings } from '../js/settings.js';
import { lookupCall } from '../js/lookup.js';
import { exportBackup, importBackup, previewImport } from '../js/backupStore.js';

let n = 0;
const fresh = () => openDB(`test-${++n}`);

test('create, list, search, soft delete and restore', async () => {
  const db = await fresh();
  const a = await createQso(db, { call: ' w1aw ', datetimeUtc: '2026-12-18T15:00:00Z', freqMHz: 14.25, mode: 'SSB' });
  assert.equal(a.call, 'W1AW');
  assert.equal(a.band, '20m');
  assert.ok(a.id && a.createdAt && a.updatedAt);
  await createQso(db, { call: 'K4ABC', datetimeUtc: '2026-12-18T16:00:00Z' });
  let list = await listQsos(db);
  assert.deepEqual(list.map((q) => q.call), ['K4ABC', 'W1AW']);
  list = await listQsos(db, { search: 'w1' });
  assert.deepEqual(list.map((q) => q.call), ['W1AW']);
  await softDelete(db, a.id);
  assert.equal((await listQsos(db)).length, 1);
  await restore(db, a.id);
  assert.equal((await listQsos(db)).length, 2);
  const before = (await getQso(db, a.id)).updatedAt;
  await new Promise((r) => setTimeout(r, 5));
  const u = await updateQso(db, a.id, { notes: 'hi', call: 'w1aw' });
  assert.equal(u.notes, 'hi');
  assert.ok(u.updatedAt > before);
});

test('same-minute contacts list newest-logged first', async () => {
  const db = await fresh();
  for (const call of ['A1A', 'B1B', 'C1C']) await createQso(db, { call, datetimeUtc: '2026-12-18T15:00:00.000Z' });
  assert.deepEqual((await listQsos(db)).map((q) => q.call), ['C1C', 'B1B', 'A1A']);
});

test('list filters by date range', async () => {
  const db = await fresh();
  await createQso(db, { call: 'A1A', datetimeUtc: '2026-12-01T00:00:00Z' });
  await createQso(db, { call: 'B1B', datetimeUtc: '2026-12-10T00:00:00Z' });
  const l = await listQsos(db, { from: '2026-12-05T00:00:00Z' });
  assert.deepEqual(l.map((q) => q.call), ['B1B']);
});

test('band from freq only when band not given; out of band stays blank', async () => {
  const db = await fresh();
  const q = await createQso(db, { call: 'A1A', datetimeUtc: '2026-12-01T00:00:00Z', freqMHz: 15 });
  assert.equal(q.band, '');
  const q2 = await createQso(db, { call: 'A1A', datetimeUtc: '2026-12-01T00:00:00Z', band: '2m' });
  assert.equal(q2.band, '2m');
});

test('worked before is case-insensitive and excludes current', async () => {
  const db = await fresh();
  const a = await createQso(db, { call: 'W1AW', datetimeUtc: '2026-11-30T12:00:00Z' });
  await createQso(db, { call: 'w1aw', datetimeUtc: '2026-12-01T12:00:00Z' });
  const wb = await workedBefore(db, ' W1aw');
  assert.equal(wb.count, 2);
  assert.equal(wb.last, '2026-12-01T12:00:00Z');
  assert.equal((await workedBefore(db, 'W1AW', a.id)).count, 1);
  assert.equal((await workedBefore(db, 'K9XYZ')).count, 0);
});

test('settings defaults and save', async () => {
  const db = await fresh();
  const s = await getSettings(db);
  assert.equal(s.lookupEnabled, true);
  assert.equal(s.defaultMode, 'SSB');
  await saveSettings(db, { myCall: 'kq4abc' });
  assert.equal((await getSettings(db)).myCall, 'KQ4ABC');
});

const okBody = { hamdb: { callsign: { call: 'W1AW', class: 'C', grid: 'FN31pr', lat: '41.71', lon: '-72.72', name: 'ARRL HQ', addr2: 'Newington', state: 'CT' }, messages: { status: 'OK' } } };
const fakeFetch = (body, calls) => async () => { calls.n++; return { ok: true, json: async () => body }; };

test('lookup caches for 30 days, refetches after, survives offline', async () => {
  const db = await fresh();
  const calls = { n: 0 };
  const t0 = Date.parse('2026-12-18T00:00:00Z');
  const r1 = await lookupCall(db, 'w1aw', fakeFetch(okBody, calls), t0);
  assert.equal(r1.found, true);
  assert.equal(r1.source, 'hamdb');
  const r2 = await lookupCall(db, 'W1AW', fakeFetch(okBody, calls), t0 + 10 * 864e5);
  assert.equal(r2.source, 'cache');
  assert.equal(calls.n, 1);
  await lookupCall(db, 'W1AW', fakeFetch(okBody, calls), t0 + 31 * 864e5);
  assert.equal(calls.n, 2);
  const offline = async () => { throw new TypeError('Failed to fetch'); };
  const r3 = await lookupCall(db, 'W1AW', offline, t0 + 90 * 864e5);
  assert.equal(r3.found, true);
  assert.equal(r3.source, 'cache');
  const r4 = await lookupCall(db, 'N0NE', offline, t0);
  assert.equal(r4.found, false);
  const nf = await lookupCall(db, 'N0NE', fakeFetch({ hamdb: { callsign: {}, messages: { status: 'NOT_FOUND' } } }, calls), t0);
  assert.equal(nf.found, false);
});

test('calls HamDB lacks go to HamQTH, then fall back to the country', async () => {
  const db = await fresh();
  const key = `hqk_${'a'.repeat(64)}`;
  const asked = [];
  const dxcc = (name, lat, lon) => ({ lat, lon, entity: { name } });
  const home = { callsign: 'OK2CQR', nick: 'Petr', name: null, qth: 'Neratovice', country: 'Czech Republic', location: { lat: 50.25, lon: 14.52, grid: 'JO70GG' }, region: { usState: null } };
  let callbook = { status: 200, body: home }, area = dxcc('Czech Republic', 50, 14);
  const net = async (url, { headers } = {}) => {
    asked.push(url);
    const r = url.includes('hamdb') ? { status: 200, body: { hamdb: { messages: { status: 'NOT_FOUND' } } } }
      : url.includes('/callbook/') ? (assert.equal(headers.authorization, `Bearer ${key}`), callbook)
        : area ? { status: 200, body: area } : { status: 404 };
    return { ok: r.status === 200, status: r.status, json: async () => r.body };
  };

  const noKey = await lookupCall(db, 'OK2CQR', net);
  assert.deepEqual(noKey, { found: false, country: 'Czech Republic', lat: 50, lon: 14, offline: false, badKey: false });
  assert.ok(!asked.some((u) => u.includes('/callbook/')));

  await saveSettings(db, { hamqthKey: key });
  const full = await lookupCall(db, 'OK2CQR', net); // the country-only answer was not cached
  assert.equal(full.source, 'hamqth');
  assert.equal(full.name, 'Petr');
  assert.equal(full.grid, 'JO70GG');
  assert.equal((await lookupCall(db, 'OK2CQR', net)).source, 'cache');

  area = dxcc('Germany', 52.5, 13.4);
  asked.length = 0;
  const abroad = await lookupCall(db, 'DL/OK2CQR', net);
  assert.ok(!asked.some((u) => u.includes('hamdb')));
  assert.deepEqual([abroad.name, abroad.country, abroad.lat, abroad.grid, abroad.qth], ['Petr', 'Germany', 52.5, '', '']);

  area = null; // country check fails: no position beats the wrong country's
  const unsure = await lookupCall(db, 'F/OK2CQR', net);
  assert.deepEqual([unsure.name, unsure.country, unsure.lat], ['Petr', '', null]);
  area = dxcc('Germany', 52.5, 13.4);

  callbook = { status: 401 };
  const bad = await lookupCall(db, 'DL9XX', net);
  assert.equal(bad.badKey, true);
  assert.equal(bad.country, 'Germany');

  callbook = { status: 404 }; area = null;
  assert.deepEqual(await lookupCall(db, 'QQ0Q', net), { found: false, offline: false, badKey: false });

  assert.ok(!JSON.stringify(await exportBackup(db)).includes('hqk_'));
});

test('export then import into another device; second import is a no-op', async () => {
  const a = await fresh();
  await saveSettings(a, { myCall: 'KQ4ABC' });
  await createQso(a, { call: 'W1AW', datetimeUtc: '2026-12-18T15:00:00Z' });
  const gone = await createQso(a, { call: 'K4DEL', datetimeUtc: '2026-12-18T15:01:00Z' });
  await softDelete(a, gone.id);
  const file = await exportBackup(a, new Date('2026-12-18T20:00:00Z'));
  assert.equal(file.qsos.length, 2);
  assert.equal((await getSettings(a)).lastExportAt, '2026-12-18T20:00:00.000Z');

  const b = await fresh();
  await createQso(b, { call: 'N9LOCAL', datetimeUtc: '2026-12-17T00:00:00Z' });
  const pv = await previewImport(b, JSON.parse(JSON.stringify(file)));
  assert.equal(pv.ok, true);
  assert.deepEqual(pv.counts, { new: 2, updated: 0, unchanged: 0, skipped: 0 });
  await importBackup(b, pv);
  assert.deepEqual((await listQsos(b)).map((q) => q.call).sort(), ['N9LOCAL', 'W1AW']);
  const pv2 = await previewImport(b, file);
  assert.deepEqual(pv2.counts, { new: 0, updated: 0, unchanged: 2, skipped: 0 });
  assert.equal((await previewImport(b, { app: 'nope' })).ok, false);
});
