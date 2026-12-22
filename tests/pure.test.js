import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandForFreq } from '../js/bands.js';
import { gridToLatLon, latLonToGrid, distanceKm, bearingDeg, greatCirclePoints } from '../js/geo.js';
import { normalizeCall, parseHamdb, parseHamqth } from '../js/lookup.js';
import { buildExport, validateImport, planMerge } from '../js/backup.js';

test('bandForFreq maps frequencies to bands', () => {
  assert.equal(bandForFreq(14.25), '20m');
  assert.equal(bandForFreq(146.52), '2m');
  assert.equal(bandForFreq(7.074), '40m');
  assert.equal(bandForFreq(446.0), '70cm');
  assert.equal(bandForFreq(15), null);
  assert.equal(bandForFreq(NaN), null);
  assert.equal(bandForFreq(undefined), null);
});

test('grid conversions', () => {
  const em67 = gridToLatLon('EM67');
  assert.ok(Math.abs(em67.lat - 37.5) < 0.01 && Math.abs(em67.lon - -87) < 0.01);
  const fn31pr = gridToLatLon('fn31pr');
  assert.ok(fn31pr.lat > 41 && fn31pr.lat < 42 && fn31pr.lon > -73 && fn31pr.lon < -72);
  assert.equal(gridToLatLon('ZZ99'), null);
  assert.equal(gridToLatLon(''), null);
  assert.ok(latLonToGrid(41.7, -72.7).startsWith('FN31'));
  assert.equal(latLonToGrid(37.7414, -87.1373).slice(0, 4), 'EM67');
});

test('distance and bearing Owensboro to Newington', () => {
  const a = { lat: 37.77, lon: -87.11 }, b = { lat: 41.7, lon: -72.73 };
  const d = distanceKm(a, b);
  assert.ok(d > 1250 && d < 1350, `distance ${d}`);
  const br = bearingDeg(a, b);
  assert.ok(br > 55 && br < 70, `bearing ${br}`);
  const pts = greatCirclePoints(a, b, 10);
  assert.equal(pts.length, 11);
  assert.ok(Math.abs(pts[0][0] - a.lat) < 1e-6 && Math.abs(pts[10][1] - b.lon) < 1e-6);
});

test('normalizeCall trims and uppercases', () => {
  assert.equal(normalizeCall(' w1aw '), 'W1AW');
  assert.equal(normalizeCall(null), '');
});

test('parseHamdb handles found and not found', () => {
  const ok = parseHamdb({ hamdb: { callsign: { call: 'KM4GZT', class: 'T', grid: 'EM67kr', lat: '37.7414113', lon: '-87.1373294', fname: 'Jeffrey', mi: 'D', name: 'Arnett', addr2: 'Owensboro', state: 'KY', country: 'United States' }, messages: { status: 'OK' } } });
  assert.equal(ok.found, true);
  assert.equal(ok.name, 'Jeffrey D Arnett');
  assert.equal(ok.qth, 'Owensboro, KY');
  assert.equal(ok.licenseClass, 'Technician');
  assert.equal(ok.lat, 37.7414113);
  assert.equal(ok.grid, 'EM67kr');
  const nf = parseHamdb({ hamdb: { callsign: { call: 'NOT_FOUND' }, messages: { status: 'NOT_FOUND' } } });
  assert.equal(nf.found, false);
  assert.equal(parseHamdb(null).found, false);
});

test('HamQTH adds the state to the QTH only when it is missing', () => {
  const qth = (v) => parseHamqth({ callsign: 'KR4RVF', qth: v, region: { usState: 'KY' } }).qth;
  assert.deepEqual(['Owensboro', 'Owensboro, KY', 'Owensboro ky', '', null].map(qth), ['Owensboro, KY', 'Owensboro, KY', 'Owensboro ky', 'KY', 'KY']);
});

const q = (id, updatedAt, extra = {}) => ({ id, call: 'W1AW', datetimeUtc: '2026-12-18T15:00:00Z', updatedAt, ...extra });

test('buildExport shape', () => {
  const e = buildExport({ myCall: 'X' }, [q('a', '2026-01-01')], new Date('2026-12-18T00:00:00Z'));
  assert.equal(e.app, 'hamlog');
  assert.equal(e.schemaVersion, 1);
  assert.equal(e.exportedAt, '2026-12-18T00:00:00.000Z');
  assert.equal(e.qsos.length, 1);
});

test('validateImport rejects bad files and skips bad records', () => {
  assert.equal(validateImport(null).ok, false);
  assert.equal(validateImport({ app: 'other', schemaVersion: 1, qsos: [] }).ok, false);
  assert.equal(validateImport({ app: 'hamlog', schemaVersion: 2, qsos: [] }).ok, false);
  assert.equal(validateImport({ app: 'hamlog', schemaVersion: 1 }).ok, false);
  const r = validateImport({ app: 'hamlog', schemaVersion: 1, qsos: [q('a', '1'), { id: 'b' }, 'junk'] });
  assert.equal(r.ok, true);
  assert.equal(r.records.length, 1);
  assert.equal(r.skipped, 2);
});

test('planMerge counts and is idempotent', () => {
  const existing = new Map([['a', q('a', '2026-01-01')], ['b', q('b', '2026-05-01')]]);
  const incoming = [q('a', '2026-02-01'), q('b', '2026-04-01'), q('c', '2026-03-01')];
  const p = planMerge(existing, incoming, 1);
  assert.deepEqual(p.counts, { new: 1, updated: 1, unchanged: 1, skipped: 1 });
  assert.deepEqual(p.toWrite.map((x) => x.id).sort(), ['a', 'c']);
  for (const r of p.toWrite) existing.set(r.id, r);
  const again = planMerge(existing, incoming, 0);
  assert.deepEqual(again.counts, { new: 0, updated: 0, unchanged: 3, skipped: 0 });
});
