import { bandForFreq } from './bands.js';
import { normalizeCall } from './lookup.js';

const uuid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() :
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));

// Monotonic ISO timestamp so two edits in the same millisecond still order. `after` keeps an edit
// newer than the version it replaces, even if that came from a device whose clock runs ahead.
let lastStamp = '';
export function stamp(after = '') {
  let s = new Date().toISOString();
  const floor = Date.parse(after) && after > lastStamp ? after : lastStamp;
  if (s <= floor) s = new Date(Date.parse(floor) + 1).toISOString();
  lastStamp = s;
  return s;
}

const STR = ['mode', 'rstSent', 'rstRcvd', 'name', 'qth', 'state', 'country', 'grid', 'licenseClass', 'myCall', 'myGrid', 'notes', 'locSource'];

function clean(fields) {
  const out = {};
  if ('call' in fields) out.call = normalizeCall(fields.call);
  if ('datetimeUtc' in fields) out.datetimeUtc = String(fields.datetimeUtc);
  if ('freqMHz' in fields) { const f = parseFloat(fields.freqMHz); out.freqMHz = Number.isFinite(f) ? f : null; }
  if ('band' in fields) out.band = String(fields.band ?? '');
  for (const k of ['lat', 'lon', 'myLat', 'myLon']) if (k in fields) { const v = parseFloat(fields[k]); out[k] = Number.isFinite(v) ? v : null; }
  for (const k of STR) if (k in fields) out[k] = String(fields[k] ?? '').trim();
  return out;
}

export async function createQso(db, fields) {
  const now = stamp();
  const c = clean(fields);
  if (!c.call) throw new Error('Callsign is required');
  const q = {
    id: uuid(), call: '', datetimeUtc: now, freqMHz: null, band: '', mode: '', rstSent: '', rstRcvd: '',
    name: '', qth: '', state: '', country: '', grid: '', licenseClass: '', myCall: '', myGrid: '', notes: '',
    lat: null, lon: null, locSource: '', myLat: null, myLon: null, ...c, createdAt: now, updatedAt: now, deleted: false,
  };
  if (!q.band && q.freqMHz != null) q.band = bandForFreq(q.freqMHz) || '';
  return db.put('qsos', q);
}

export const getQso = (db, id) => db.get('qsos', id);

export async function updateQso(db, id, fields) {
  const cur = await db.get('qsos', id);
  if (!cur) throw new Error('Contact not found');
  const next = { ...cur, ...clean(fields), updatedAt: stamp(cur.updatedAt) };
  if (!next.call) throw new Error('Callsign is required');
  return db.put('qsos', next);
}

export const softDelete = (db, id) => setDeleted(db, id, true);
export const restore = (db, id) => setDeleted(db, id, false);
async function setDeleted(db, id, deleted) {
  const cur = await db.get('qsos', id);
  if (cur) await db.put('qsos', { ...cur, deleted, updatedAt: stamp(cur.updatedAt) });
}

const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);

// Newest first; contacts in the same minute keep the order they were logged.
export async function listQsos(db, { search = '', from = '', to = '' } = {}) {
  const s = normalizeCall(search);
  return (await db.getAll('qsos'))
    .filter((q) => !q.deleted)
    .filter((q) => !s || q.call.includes(s))
    .filter((q) => (!from || q.datetimeUtc >= from) && (!to || q.datetimeUtc <= to))
    .sort((a, b) => cmp(b.datetimeUtc, a.datetimeUtc) || cmp(b.createdAt, a.createdAt));
}

export async function workedBefore(db, rawCall, excludeId = null) {
  const call = normalizeCall(rawCall);
  if (!call) return { count: 0, last: null };
  const hits = (await db.getByIndex('qsos', 'call', call)).filter((q) => !q.deleted && q.id !== excludeId);
  const last = hits.reduce((m, q) => (!m || q.datetimeUtc > m ? q.datetimeUtc : m), null);
  return { count: hits.length, last };
}
