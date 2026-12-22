import { normalizeCall } from './lookup.js';
import { stamp } from './qsos.js';

export const DEFAULT_SETTINGS = {
  myCall: '', myGrid: '', defaultBand: '20m', defaultMode: 'SSB',
  lookupEnabled: true, lastExportAt: null, persistAsked: false,
  timeDisplay: 'local', useDeviceLocation: true, lastPosition: null,
  myCallAt: null, // when the callsign was last changed, so the newest one wins across devices
  hamqthKey: '', // stays on this device, like the sign-in
  sync: null, // { user, token, since, epoch, at } while signed in to the server
};

export async function getSettings(db) {
  const rows = await db.getAll('settings');
  const s = { ...DEFAULT_SETTINGS };
  for (const r of rows) s[r.key] = r.value;
  return s;
}

export async function saveSettings(db, patch) {
  const p = { ...patch };
  if ('myCall' in p) { p.myCall = normalizeCall(p.myCall); p.myCallAt = stamp((await getSettings(db)).myCallAt || ''); }
  if ('myGrid' in p) p.myGrid = String(p.myGrid || '').trim();
  await db.putMany('settings', Object.entries(p).map(([key, value]) => ({ key, value })));
  return getSettings(db);
}
