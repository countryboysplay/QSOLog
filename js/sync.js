import { getSettings } from './settings.js';

// Keeps this device's log and the copy on the server the same. The newest edit of a contact wins.
export const SYNC_URL = 'https://qsolog.lindsayfam.org';
const PUSH = 500;

// `synced` on a contact is the updatedAt the server is known to have.
const isPending = (q) => (q.synced ?? null) !== (q.updatedAt || '');
export const pendingCount = async (db) => (await db.getAll('qsos')).filter(isPending).length;

async function post(path, body, token) {
  let res;
  try {
    res = await fetch(SYNC_URL + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
  } catch { throw new Error('Can\u2019t reach the server.'); }
  const out = await res.json().catch(() => null);
  if (!res.ok || !out) throw Object.assign(new Error(out?.error || 'The server had a problem.'), { status: res.status });
  return out;
}

export async function signIn(db, user, password) {
  const { token } = await post('/login', { user, password });
  await db.put('settings', { key: 'sync', value: { user, token, since: 0, epoch: null, at: null } });
}

export async function signOut(db) {
  const { sync } = await getSettings(db);
  await db.del('settings', 'sync');
  if (sync) post('/logout', {}, sync.token).catch(() => {}); // not awaited: a slow network must not hold up an erase
}

// Save one server answer in a single transaction. Stops if the device was signed out or erased meanwhile.
function apply(db, token, res, at) {
  return new Promise((resolve, reject) => {
    const tx = db.raw.transaction(['qsos', 'settings'], 'readwrite');
    const qsos = tx.objectStore('qsos');
    const settings = tx.objectStore('settings');
    let changed = 0;
    let live = false;
    tx.oncomplete = () => resolve({ changed, live });
    tx.onerror = tx.onabort = () => reject(tx.error);
    settings.get('sync').onsuccess = (e) => {
      const cur = e.target.result?.value;
      if (cur?.token !== token) return;
      live = true;
      settings.put({ key: 'sync', value: { ...cur, since: res.rev, epoch: res.epoch, at } });
      for (const q of res.qsos) {
        const theirs = q.updatedAt || '';
        qsos.get(q.id).onsuccess = (ev) => {
          const mine = ev.target.result;
          if (mine && (mine.updatedAt || '') > theirs) return; // edited here since: stays pending
          if (!mine || theirs > (mine.updatedAt || '')) changed++;
          qsos.put({ ...q, synced: theirs });
        };
      }
      if (res.myCall) settings.get('myCallAt').onsuccess = (ev) => {
        if (res.myCall.at <= (ev.target.result?.value || '')) return;
        changed++;
        settings.put({ key: 'myCall', value: res.myCall.value });
        settings.put({ key: 'myCallAt', value: res.myCall.at });
      };
    };
  });
}

// One full pass: send what the server lacks, take what this device lacks. Returns how many things changed here.
export async function syncOnce(db) {
  let changed = 0;
  let queue = null;
  for (;;) {
    const s = await getSettings(db);
    if (!s.sync) return changed;
    const { token, since, epoch } = s.sync;
    // No epoch yet means a first contact (or a replaced server), so offer everything.
    queue ??= (await db.getAll('qsos')).filter((q) => !epoch || isPending(q));
    const res = await post('/sync', {
      since, epoch, qsos: queue.slice(0, PUSH).map(({ synced, ...q }) => q),
      // '0' is older than any real date: a callsign set before syncing existed.
      myCall: s.myCall || s.myCallAt ? { value: s.myCall, at: s.myCallAt || '0' } : null,
    }, token);
    if (res.reset) {
      await db.put('settings', { key: 'sync', value: { ...s.sync, since: 0, epoch: null } });
      queue = null;
      continue;
    }
    queue = queue.slice(PUSH);
    const r = await apply(db, token, res, new Date().toISOString());
    changed += r.changed;
    if (!r.live || (!queue.length && !res.more)) return changed;
  }
}

export const status = { busy: false, error: '', signedOut: false };
let again = false;

// Safe to call any time; calls made during a pass cause one more pass.
export async function requestSync(db) {
  if (status.busy) { again = true; return; }
  if (!(await getSettings(db)).sync || status.busy) return;
  status.busy = true;
  const tell = (changed) => window.dispatchEvent(new CustomEvent('qsolog-sync', { detail: { changed } }));
  tell(0);
  let changed = 0;
  try {
    do { again = false; changed += await syncOnce(db); } while (again);
    status.error = ''; status.signedOut = false;
  } catch (e) {
    status.error = e.status === 401 ? 'Sign in again to keep backing up.' : e.message;
    if (e.status === 401 && !status.signedOut) changed++; // redraw, so the logbook says backup stopped
    status.signedOut = e.status === 401;
  }
  status.busy = false;
  tell(changed);
}
