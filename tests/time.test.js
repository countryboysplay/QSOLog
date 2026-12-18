process.env.TZ = 'America/Chicago';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toLocalInput, fromLocalInput, localDayKey, fmtTime } from '../js/ui.js';
import { homePosition } from '../js/location.js';

test('date/time input is local and stored as UTC', () => {
  assert.equal(fromLocalInput('2026-12-18T09:48'), '2026-12-18T15:48:00.000Z');
  assert.equal(toLocalInput('2026-12-18T15:48:00.000Z'), '2026-12-18T09:48');
  // summer time (CDT, UTC-5)
  assert.equal(fromLocalInput('2026-07-04T20:00'), '2026-07-05T01:00:00.000Z');
});

test('day grouping uses the local calendar day', () => {
  assert.equal(localDayKey('2026-12-19T02:30:00.000Z'), '2026-12-18');
});

test('time shows local by default, UTC on request', () => {
  assert.equal(fmtTime('2026-12-18T15:48:00.000Z', 'utc'), '15:48Z');
  assert.match(fmtTime('2026-12-18T15:48:00.000Z', 'local'), /^9:48\s?AM$/);
});

test('home position prefers device location, then grid', () => {
  const dev = homePosition({ lastPosition: { lat: 37.77, lon: -87.11, at: '2026-12-18T15:00:00Z' }, myGrid: 'FN31', useDeviceLocation: true });
  assert.deepEqual([dev.lat, dev.lon, dev.source], [37.77, -87.11, 'device']);
  const off = homePosition({ lastPosition: { lat: 37.77, lon: -87.11 }, myGrid: 'EM67', useDeviceLocation: false });
  assert.equal(off.source, 'grid');
  assert.equal(homePosition({ myGrid: '', lastPosition: null, useDeviceLocation: true }), null);
});
