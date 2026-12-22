const CLASS_NAMES = { T: 'Technician', G: 'General', E: 'Extra', A: 'Advanced', N: 'Novice', P: 'Tech Plus', C: 'Club' };
export const CACHE_DAYS = 30;
export const hamdbUrl = (call) => `https://api.hamdb.org/v1/${encodeURIComponent(call)}/json/hamlog`;
const HAMQTH = 'https://www.hamqth.com/api/v2';
export const isHamqthKey = (s) => /^hqk_[0-9a-f]{64}$/i.test(s);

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

export function parseHamqth(c) {
  if (!c || !c.callsign) return { found: false };
  const state = clean(c.region?.usState);
  const qth = clean(c.qth);
  return {
    found: true, by: 'hamqth',
    name: clean(c.name) || clean(c.nick), // the full name is empty when the station hides it
    qth: qth.toUpperCase().split(/[\s,]+/).pop() === state.toUpperCase() ? qth : [qth, state].filter(Boolean).join(', '), // many people type the state themselves
    state,
    country: clean(c.country),
    grid: clean(c.location?.grid),
    licenseClass: '',
    lat: c.location?.lat ?? null,
    lon: c.location?.lon ?? null,
  };
}

// The country and rough position that a callsign's prefix stands for.
export function parseDxcc(d) {
  return d?.entity?.name ? { country: d.entity.name, lat: d.lat ?? null, lon: d.lon ?? null } : null;
}

// Look a callsign up: fresh cache, HamDB, HamQTH (needs a key), stale cache, then only the country.
export async function lookupCall(db, rawCall, fetchFn = globalThis.fetch, now = Date.now()) {
  const call = normalizeCall(rawCall);
  if (!call) return { found: false };
  const cached = await db.get('lookupCache', call);
  if (cached && now - cached.fetchedAt < CACHE_DAYS * 864e5) return { ...cached.data, source: 'cache' };

  const key = (await db.get('settings', 'hamqthKey'))?.value;
  const portable = call.includes('/');
  const signal = AbortSignal.timeout(10000); // for all the services together: saving waits for this
  let offline = false, badKey = false;
  const ask = async (url, headers) => {
    try {
      const res = await fetchFn(url, { signal, headers });
      if (res.status === 404) return null;
      if (res.status === 401) { badKey = true; return null; }
      if (!res.ok) throw new Error(`Lookup ${res.status}`);
      return await res.json();
    } catch { offline = true; return null; }
  };
  const askDxcc = async () => parseDxcc(await ask(`${HAMQTH}/dxcc?callsign=${encodeURIComponent(call)}`));

  let data = portable ? { found: false } : parseHamdb(await ask(hamdbUrl(call))); // HamDB can't take a slash
  if (!data.found && key) {
    data = parseHamqth(await ask(`${HAMQTH}/callbook/${encodeURIComponent(call)}?app=QSOLog`, { authorization: `Bearer ${key}` }));
    // DL/W1AW returns the home record in the US, but the station is in Germany.
    if (data.found && portable) {
      const at = await askDxcc();
      if (at?.country !== data.country) Object.assign(data, { country: '', lat: null, lon: null }, at, { qth: '', state: '', grid: '' });
    }
  }
  if (data.found) {
    if (!offline) await db.put('lookupCache', { call, data, fetchedAt: now }); // a service that failed may have more to add
    return { ...data, source: data.by || 'hamdb' };
  }
  if (offline && cached) return { ...cached.data, source: 'cache' };
  const area = await askDxcc();
  return { found: false, ...area, offline: offline && !area, badKey };
}
