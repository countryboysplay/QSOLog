export const APP_ID = 'hamlog';
export const SCHEMA_VERSION = 1;

export function buildExport(settings, qsos, now = new Date()) {
  return { app: APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), settings, qsos };
}

export function exportFilename(now = new Date()) {
  return `hamlog-backup-${now.toISOString().slice(0, 10)}.json`;
}

const isRecord = (r) => r && typeof r === 'object' && typeof r.id === 'string' && r.id &&
  typeof r.call === 'string' && r.call && typeof r.datetimeUtc === 'string' && r.datetimeUtc;

export function validateImport(obj) {
  if (!obj || typeof obj !== 'object') return { ok: false, error: 'This file is not a QSOLog backup.' };
  if (obj.app !== APP_ID) return { ok: false, error: 'This file is not a QSOLog backup.' };
  if (obj.schemaVersion !== SCHEMA_VERSION) return { ok: false, error: `This backup is from a newer version of QSOLog (format ${obj.schemaVersion}).` };
  if (!Array.isArray(obj.qsos)) return { ok: false, error: 'This backup has no contact list.' };
  const records = obj.qsos.filter(isRecord);
  return { ok: true, records, skipped: obj.qsos.length - records.length, settings: obj.settings || null };
}

// Decide what to write: new ids, or ids whose updatedAt is later than what we have.
export function planMerge(existing, incoming, skipped = 0) {
  const counts = { new: 0, updated: 0, unchanged: 0, skipped };
  const toWrite = [];
  for (const r of incoming) {
    const cur = existing.get(r.id);
    if (!cur) { counts.new++; toWrite.push(r); }
    else if (String(r.updatedAt || '') > String(cur.updatedAt || '')) { counts.updated++; toWrite.push(r); }
    else counts.unchanged++;
  }
  return { toWrite, counts };
}
