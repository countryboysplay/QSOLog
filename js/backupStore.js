import { buildExport, validateImport, planMerge } from './backup.js';
import { getSettings, saveSettings } from './settings.js';

export async function exportBackup(db, now = new Date()) {
  // The sign-in key, HamQTH key and sync marks belong to this device only; never put them in a file.
  const { sync, hamqthKey, ...settings } = await getSettings(db);
  const qsos = (await db.getAll('qsos')).map(({ synced, ...q }) => q);
  const file = buildExport(settings, qsos, now);
  await saveSettings(db, { lastExportAt: file.exportedAt });
  return file;
}

// Check a parsed file and work out what an import would do, without writing.
export async function previewImport(db, obj) {
  const v = validateImport(obj);
  if (!v.ok) return v;
  const existing = new Map((await db.getAll('qsos')).map((q) => [q.id, q]));
  const plan = planMerge(existing, v.records, v.skipped);
  return { ok: true, ...plan };
}

export async function importBackup(db, preview) {
  if (!preview?.ok) throw new Error('Nothing to import');
  await db.putMany('qsos', preview.toWrite.map(({ synced, ...q }) => q));
  return preview.counts;
}
