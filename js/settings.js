import { normalizeCall } from './lookup.js';

export const DEFAULT_SETTINGS = {
  myCall: '', myGrid: '', defaultBand: '20m', defaultMode: 'SSB',
  lookupEnabled: true, lastExportAt: null, persistAsked: false,
  timeDisplay: 'local', useDeviceLocation: true, lastPosition: null,
};

export async function getSettings(db) {
  const rows = await db.getAll('settings');
  const s = { ...DEFAULT_SETTINGS };
  for (const r of rows) s[r.key] = r.value;
  return s;
}

export async function saveSettings(db, patch) {
  const p = { ...patch };
  if ('myCall' in p) p.myCall = normalizeCall(p.myCall);
  if ('myGrid' in p) p.myGrid = String(p.myGrid || '').trim();
  await db.putMany('settings', Object.entries(p).map(([key, value]) => ({ key, value })));
  return getSettings(db);
}
