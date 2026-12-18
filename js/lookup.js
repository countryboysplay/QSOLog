const CLASS_NAMES = { T: 'Technician', G: 'General', E: 'Extra', A: 'Advanced', N: 'Novice', P: 'Tech Plus', C: 'Club' };
export const CACHE_DAYS = 30;
export const hamdbUrl = (call) => `https://api.hamdb.org/v1/${encodeURIComponent(call)}/json/hamlog`;

export function normalizeCall(s) {
  return String(s ?? '').trim().toUpperCase();
}

const clean = (v) => (v == null ? '' : String(v).trim());

export function parseHamdb(json) {
  const h = json && json.hamdb;
  if (!h || !h.messages || h.messages.status !== 'OK' || !h.callsign) return { found: false };
  const c = h.callsign;
  const name = [clean(c.fname), clean(c.mi), clean(c.name), clean(c.suffix)].filter(Boolean).join(' ');
  const qth = [clean(c.addr2), clean(c.state)].filter(Boolean).join(', ');
  const lat = parseFloat(c.lat), lon = parseFloat(c.lon);
  return {
    found: true,
    name,
    qth,
    state: clean(c.state),
    country: clean(c.country),
    grid: clean(c.grid),
    licenseClass: CLASS_NAMES[clean(c.class)] || clean(c.class),
    lat: Number.isFinite(lat) ? lat : null,
    lon: Number.isFinite(lon) ? lon : null,
  };
}

// Look a callsign up: cache first (if fresh), then HamDB, then stale cache.
export async function lookupCall(db, rawCall, fetchFn = globalThis.fetch, now = Date.now()) {
  const call = normalizeCall(rawCall);
  if (!call) return { found: false };
  const cached = await db.get('lookupCache', call);
  if (cached && now - cached.fetchedAt < CACHE_DAYS * 864e5) return { ...cached.data, source: 'cache' };
  try {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 10000) : null;
    const res = await fetchFn(hamdbUrl(call), ctrl ? { signal: ctrl.signal } : undefined);
    if (timer) clearTimeout(timer);
    if (!res.ok) throw new Error(`HamDB ${res.status}`);
    const data = parseHamdb(await res.json());
    if (data.found) await db.put('lookupCache', { call, data, fetchedAt: now });
    return { ...data, source: 'hamdb' };
  } catch {
    if (cached) return { ...cached.data, source: 'cache' };
    return { found: false, offline: true };
  }
}
