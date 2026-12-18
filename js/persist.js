import { getSettings, saveSettings } from './settings.js';

// Ask the browser to keep our data under storage pressure (once).
export async function askPersist(db) {
  const s = await getSettings(db);
  if (s.persistAsked || !navigator.storage?.persist) return;
  await saveSettings(db, { persistAsked: true });
  try { await navigator.storage.persist(); } catch { /* not supported */ }
}
