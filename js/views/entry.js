import { createQso, updateQso, getQso, softDelete, workedBefore } from '../qsos.js';
import { lookupCall, normalizeCall } from '../lookup.js';
import { bandForFreq, BAND_NAMES, defaultRst } from '../bands.js';
import { gridToLatLon, distanceMi, bearingDeg } from '../geo.js';
import { homePosition, refreshLocation } from '../location.js';
import { askPersist } from '../persist.js';
import { esc, icon, $, toast, toLocalInput, fromLocalInput, fmtShortDay, zoneName, pad } from '../ui.js';

const MAIN_MODES = ['SSB', 'FM', 'CW', 'FT8'];
const MORE_MODES = ['FT4', 'AM', 'RTTY', 'DIGI'];
// Kept between "Save & next" entries.
let carry = null;
let offNet = null;

export async function renderEntry(ctx, id) {
  const { db, settings, view, go } = ctx;
  const existing = id ? await getQso(db, id) : null;
  if (id && !existing) { go('#/'); return; }
  const base = existing || {
    call: '', datetimeUtc: new Date().toISOString(), freqMHz: carry?.freqMHz ?? null,
    band: carry?.band ?? settings.defaultBand, mode: carry?.mode ?? settings.defaultMode,
    name: '', qth: '', state: '', country: '', grid: '', licenseClass: '', notes: '', lat: null, lon: null, locSource: '',
  };
  const f = { ...base, rstSent: base.rstSent || defaultRst(base.mode), rstRcvd: base.rstRcvd || defaultRst(base.mode) };
  let bandTouched = !!existing;
  const utc = settings.timeDisplay === 'utc';
  const toInput = (iso) => (utc ? (iso ? new Date(iso).toISOString().slice(0, 16) : '') : toLocalInput(iso));
  const fromInput = (v) => (utc ? (v ? new Date(v + ':00Z').toISOString() : new Date().toISOString()) : fromLocalInput(v));
  let lookupSeq = 0;
  let lookedUp = existing ? existing.call : '';
  let pendingLookup = null;

  const modeBtns = () => MAIN_MODES.map((m) => `<button type="button" class="seg" data-mode="${m}" aria-pressed="${f.mode === m}">${m}</button>`).join('');
  view.innerHTML = `
  <form class="screen with-actions" id="qso-form" novalidate>
    <div class="topbar">
      <a href="#/" class="back raised" aria-label="Back to logbook">${icon.back({ size: 22, width: 2.2 })}</a>
      <h1 class="grow" style="font-size:22px">${existing ? 'Edit contact' : 'Log contact'}</h1>
      <span class="status-dot${navigator.onLine ? '' : ' off'}" id="net"><i></i>${navigator.onLine ? 'Online' : 'Offline'}</span>
    </div>

    <div class="field">
      <label class="lbl" for="call">Callsign</label>
      <div class="row">
        <input id="call" name="call" class="input callin mono grow" value="${esc(f.call)}" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search" required>
        <button type="button" class="btn icon raised" id="lookup" aria-label="Look up callsign" style="width:62px;height:62px;border-radius:16px">${icon.search({ stroke: '#76A9D5', width: 2.2 })}</button>
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap;min-height:22px">
        <span id="wb"></span><span id="lookup-status" class="quiet" style="font-size:12px"></span>
      </div>
    </div>

    <div class="info raised">
      <div class="field full"><label class="lbl" for="name">Name</label><input id="name" value="${esc(f.name)}" autocomplete="off"></div>
      <div class="field"><label class="lbl" for="qth">QTH</label><input id="qth" value="${esc(f.qth)}" autocomplete="off"></div>
      <div class="field"><label class="lbl" for="grid">Grid</label><input id="grid" class="mono" value="${esc(f.grid)}" autocomplete="off" autocapitalize="characters" style="color:var(--blue-text)"></div>
      <div class="field"><label class="lbl" for="cls">Class</label><input id="cls" value="${esc(f.licenseClass)}" autocomplete="off"></div>
      <div class="field"><span class="lbl">Distance</span><span class="readout" id="dist">—</span></div>
    </div>

    <div class="field">
      <label class="lbl" for="dt">Date / time (${utc ? 'UTC' : esc(zoneName())})</label>
      <div class="row">
        <input id="dt" type="datetime-local" class="input mono grow" value="${toInput(f.datetimeUtc)}">
        <button type="button" class="btn amber-text" id="now">Now</button>
      </div>
    </div>

    <div class="grid2">
      <div class="field"><label class="lbl" for="freq">Frequency (MHz)</label><input id="freq" class="input mono" inputmode="decimal" value="${f.freqMHz ?? ''}" placeholder="14.250"></div>
      <div class="field"><label class="lbl" for="band">Band</label>
        <select id="band" class="input" style="color:var(--blue-text)"><option value="">—</option>${BAND_NAMES.map((b) => `<option${b === f.band ? ' selected' : ''}>${b}</option>`).join('')}</select></div>
    </div>

    <div class="field">
      <span class="lbl" id="mode-lbl">Mode</span>
      <div class="grid4" role="group" aria-labelledby="mode-lbl" id="modes">${modeBtns()}</div>
      <select id="more-mode" class="input" aria-label="Other mode" style="height:42px;font-size:14px;${MORE_MODES.includes(f.mode) ? 'color:var(--amber)' : ''}">
        <option value="">Other mode…</option>${MORE_MODES.map((m) => `<option${m === f.mode ? ' selected' : ''}>${m}</option>`).join('')}</select>
    </div>

    <div class="grid2">
      <div class="field"><label class="lbl" for="rsts">RST sent</label><input id="rsts" class="input mono" inputmode="numeric" value="${esc(f.rstSent)}"></div>
      <div class="field"><label class="lbl" for="rstr">RST rcvd</label><input id="rstr" class="input mono" inputmode="numeric" value="${esc(f.rstRcvd)}"></div>
    </div>

    <div class="field"><label class="lbl" for="notes">Notes</label><textarea id="notes" class="input">${esc(f.notes)}</textarea></div>

    ${existing ? `<button type="button" class="btn danger" id="del">${icon.trash({ size: 18 })}Delete contact</button>` : ''}

    <div class="actions"><div class="inner">
      ${existing ? '' : '<button type="submit" class="btn big raised" data-next="1">Save &amp; next</button>'}
      <button type="submit" class="btn big primary">Save</button>
    </div></div>
  </form>`;

  const el = (s) => $(s, view);
  let timeTouched = !!existing;
  let me = homePosition(settings);

  const showDistance = () => {
    const there = Number.isFinite(f.lat) && f.lat !== null ? { lat: f.lat, lon: f.lon } : gridToLatLon(el('#grid').value);
    el('#dist').textContent = me && there ? `${Math.round(distanceMi(me, there)).toLocaleString()} mi · ${Math.round(bearingDeg(me, there))}°` : '—';
  };

  const showWorked = async () => {
    const call = normalizeCall(el('#call').value);
    const wb = await workedBefore(db, call, existing?.id);
    el('#wb').innerHTML = wb.count ? `<span class="tag again" style="font-size:12px;padding:4px 8px">Worked ${wb.count}× · last ${esc(fmtShortDay(wb.last))}</span>` : '';
  };

  const doLookup = () => (pendingLookup = runLookup().finally(() => { pendingLookup = null; }));
  const runLookup = async () => {
    const call = normalizeCall(el('#call').value);
    el('#call').value = call;
    if (!call || call === lookedUp) return;
    lookedUp = call;
    if (!settings.lookupEnabled) { await fillFromLog(call); return; }
    const seq = ++lookupSeq;
    el('#lookup-status').textContent = 'Looking up…';
    const r = await lookupCall(db, call);
    if (seq !== lookupSeq) return;
    if (!r.found) {
      f.lat = null; f.lon = null; f.locSource = '';
      const reused = await fillFromLog(call);
      f.country ||= r.country || '';
      if (f.lat == null && r.lat != null && !el('#grid').value.trim()) { f.lat = r.lat; f.lon = r.lon; f.locSource = 'dxcc'; }
      el('#lookup-status').textContent = (r.badKey ? 'HamQTH refused your key: make a new one and paste it in Settings. ' : '')
        + (reused ? 'Filled from your earlier contact' : r.country ? `Only the country was found: ${r.country}. The map position is rough.` : r.offline ? 'Offline: fill in by hand' : 'Not found');
      showDistance();
      return;
    }
    el('#lookup-status').textContent = r.source === 'cache' ? 'From saved lookup' : `Found on ${r.source === 'hamqth' ? 'HamQTH' : 'HamDB'}`;
    el('#name').value = r.name; el('#qth').value = r.qth; el('#grid').value = r.grid; el('#cls').value = r.licenseClass;
    f.state = r.state; f.country = r.country; f.lat = r.lat; f.lon = r.lon; f.locSource = r.lat != null ? r.by || 'hamdb' : '';
    showDistance();
  };

  // Reuse what was logged last time for this call (offline, or calls no service knows).
  const fillFromLog = async (call) => {
    const prev = (await db.getByIndex('qsos', 'call', call)).filter((q) => !q.deleted && q.id !== existing?.id)
      .sort((a, b) => (a.datetimeUtc < b.datetimeUtc ? 1 : -1))[0];
    if (!prev) return false;
    for (const [sel, key] of [['#name', 'name'], ['#qth', 'qth'], ['#grid', 'grid'], ['#cls', 'licenseClass']]) if (!el(sel).value) el(sel).value = prev[key] || '';
    f.state = prev.state; f.country = prev.country;
    if (prev.lat != null) { f.lat = prev.lat; f.lon = prev.lon; f.locSource = prev.locSource; }
    showDistance();
    return true;
  };

  let wbTimer;
  el('#call').addEventListener('input', () => {
    // The form can sit open for hours: a new contact starts when its callsign is typed.
    if (!timeTouched) el('#dt').value = toInput(new Date().toISOString());
    clearTimeout(wbTimer); wbTimer = setTimeout(showWorked, 250); f.lat = null; f.lon = null; f.locSource = ''; f.state = ''; f.country = '';
  });
  el('#dt').addEventListener('input', () => { timeTouched = true; });
  el('#call').addEventListener('change', doLookup);
  el('#call').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el('#call').blur(); } });
  el('#lookup').addEventListener('click', () => { lookedUp = ''; doLookup(); });
  el('#grid').addEventListener('input', () => { if (f.locSource !== 'hamdb') { f.lat = null; f.lon = null; } showDistance(); });
  el('#now').addEventListener('click', () => { el('#dt').value = toInput(new Date().toISOString()); });
  el('#band').addEventListener('change', () => { bandTouched = true; });
  el('#freq').addEventListener('input', () => {
    const b = bandForFreq(el('#freq').value);
    if (b && (!bandTouched || !el('#band').value)) el('#band').value = b;
  });
  const setMode = (m) => {
    const oldDefault = defaultRst(f.mode);
    f.mode = m;
    for (const id of ['#rsts', '#rstr']) if (!el(id).value || el(id).value === oldDefault) el(id).value = defaultRst(m);
    el('#modes').innerHTML = modeBtns();
    el('#more-mode').value = MORE_MODES.includes(m) ? m : '';
    el('#more-mode').style.color = MORE_MODES.includes(m) ? 'var(--amber)' : '';
  };
  el('#modes').addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) setMode(b.dataset.mode); });
  el('#more-mode').addEventListener('change', (e) => { if (e.target.value) setMode(e.target.value); });
  const onNet = () => { const n = el('#net'); if (!n) return; n.className = `status-dot${navigator.onLine ? '' : ' off'}`; n.lastChild.textContent = navigator.onLine ? 'Online' : 'Offline'; };
  offNet?.(); // "Save & next" draws the form again without leaving the screen
  offNet = () => { window.removeEventListener('online', onNet); window.removeEventListener('offline', onNet); offNet = null; };
  window.addEventListener('online', onNet); window.addEventListener('offline', onNet);

  el('#del')?.addEventListener('click', async () => {
    await softDelete(db, existing.id);
    sessionStorage.setItem('qsolog-deleted', JSON.stringify({ id: existing.id, call: existing.call }));
    go('#/');
  });

  el('#qso-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const call = normalizeCall(el('#call').value);
    if (!call) { el('#call').focus(); toast('Enter a callsign first.'); return; }
    if (pendingLookup) await pendingLookup;
    if (call !== lookedUp) await doLookup();
    const grid = el('#grid').value.trim();
    let lat = f.lat, lon = f.lon, locSource = f.locSource;
    if (lat == null && grid) { const g = gridToLatLon(grid); if (g) { lat = g.lat; lon = g.lon; locSource = 'grid'; } }
    const fields = {
      call, datetimeUtc: fromInput(el('#dt').value), freqMHz: el('#freq').value, band: el('#band').value, mode: f.mode,
      rstSent: el('#rsts').value, rstRcvd: el('#rstr').value, name: el('#name').value, qth: el('#qth').value, grid,
      licenseClass: el('#cls').value, state: f.state, country: f.country, notes: el('#notes').value, lat, lon, locSource,
    };
    if (!existing) Object.assign(fields, { myCall: settings.myCall, myGrid: settings.myGrid, myLat: me?.lat ?? null, myLon: me?.lon ?? null });
    try {
      if (existing) await updateQso(db, existing.id, fields); else await createQso(db, fields);
    } catch (err) { toast(err.message || 'Could not save.'); return; }
    askPersist(db);
    const next = e.submitter?.dataset.next;
    carry = { freqMHz: fields.freqMHz, band: fields.band, mode: fields.mode };
    toast(`Saved ${call}`);
    ctx.onSaved?.();
    if (next || ctx.onSaved) { await renderEntry(ctx, null); $('#call', view).focus(); } else go('#/');
  });

  showWorked();
  showDistance();
  // Use where the phone is right now for distance and the station position on this contact.
  if (!existing && settings.useDeviceLocation !== false) {
    refreshLocation(db, settings).then(() => { me = homePosition(settings); showDistance(); }).catch(() => {});
  }
  if (!existing) setTimeout(() => el('#call')?.focus(), 50);
  return () => offNet?.();
}
