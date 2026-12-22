import { listQsos, restore } from '../qsos.js';
import { pendingCount, status } from '../sync.js';
import { distanceMi } from '../geo.js';
import { homePosition } from '../location.js';
import { esc, icon, fmtShortDay, fmtTime, fmtDay, dayKey, daysAgo, $, toast } from '../ui.js';

const FILTERS = ['All', 'Today', 'This week', 'Worked before'];
let filter = 'All';
let search = '';

export async function renderLogbook(ctx) {
  const { db, settings, view } = ctx;
  const all = await listQsos(db);
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
  const states = new Set(all.map((q) => q.state).filter(Boolean));
  const sinceExport = settings.lastExportAt ? all.filter((q) => q.updatedAt > settings.lastExportAt).length : all.length;
  const age = daysAgo(settings.lastExportAt);
  let remind = '';
  if (settings.sync) {
    const waiting = await pendingCount(db);
    if (status.signedOut) remind = 'Backup is paused. Sign in to your server again.';
    else if (waiting && daysAgo(settings.sync.at) !== 0) remind = `${waiting} contact${waiting === 1 ? '' : 's'} not backed up to your server yet`;
  } else if (sinceExport > 0 && (age === null || age >= 7)) {
    remind = `${sinceExport} contact${sinceExport === 1 ? '' : 's'} not backed up ${age === null ? '(never exported)' : `(last export ${age} days ago)`}`;
  }

  view.innerHTML = `
  <div class="screen log">
    <div class="row phone-only" style="justify-content:space-between">
      <img class="brand" src="assets/logo-horizontal.svg" alt="QSOLog, amateur radio logbook">
      <a href="#/settings" class="callchip inset" aria-label="Station settings">${esc(settings.myCall || 'SET CALL')}</a>
    </div>
    <div class="raised grid3 totals">
      <div class="stat"><b>${all.length}</b><span>Contacts</span></div>
      <div class="stat"><b style="color:var(--blue-text)">${all.filter((q) => q.datetimeUtc >= weekAgo).length}</b><span>This week</span></div>
      <div class="stat"><b style="color:var(--amber)">${states.size}</b><span>States</span></div>
    </div>
    ${remind ? `<div class="banner raised" role="status">${icon.warn({ size: 22, stroke: '#E67E22' })}
      <div class="grow">${remind}</div>
      <a href="#/settings" style="font-weight:700;font-size:13px;padding:10px 4px">Back up</a></div>` : ''}
    <label class="search inset">${icon.search({ size: 18, stroke: '#9AA0A6' })}
      <input type="search" id="search" placeholder="Search callsign" aria-label="Search callsign" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(search)}">
    </label>
    <div class="chips" role="group" aria-label="Filter">
      ${FILTERS.map((f) => `<button type="button" class="chip" data-f="${f}" aria-pressed="${f === filter}">${f}</button>`).join('')}
    </div>
    <div class="list" id="list"></div>
  </div>`;

  const counts = new Map();
  for (const q of all) counts.set(q.call, (counts.get(q.call) || 0) + 1);

  const me = homePosition(settings);
  const thisYear = new Date().getFullYear();
  const drawList = () => {
    const s = search.trim().toUpperCase();
    const mode = settings.timeDisplay;
    const today = dayKey(new Date().toISOString(), mode);
    let rows = all.filter((q) => !s || q.call.includes(s));
    if (filter === 'Today') rows = rows.filter((q) => dayKey(q.datetimeUtc, mode) === today);
    if (filter === 'This week') rows = rows.filter((q) => q.datetimeUtc >= weekAgo);
    if (filter === 'Worked before') rows = rows.filter((q) => counts.get(q.call) > 1);
    const list = $('#list');
    if (!all.length) {
      list.innerHTML = `<div class="empty">${icon.list({ size: 32, stroke: '#9AA0A6' })}<b>No contacts yet</b><span>Your log is stored on this device. Tap + to log your first contact, or sign in to your server in Settings to bring your log here.</span></div>`;
      return;
    }
    if (!rows.length) { list.innerHTML = `<div class="empty"><span>No contacts match.</span></div>`; return; }
    let lastDay = '';
    const head = `<div class="cells head">${['Date and time', 'Callsign', 'Name', 'QTH', 'Band', 'Mode', 'RST sent / rcvd', 'Grid', 'Miles'].map((h) => `<span>${h}</span>`).join('')}</div>`;
    list.innerHTML = head + rows.slice(0, 300).map((q) => {
      const day = dayKey(q.datetimeUtc, mode);
      const dayHead = day !== lastDay ? `<div class="day">${esc(fmtDay(q.datetimeUtc, mode))}</div>` : '';
      lastDay = day;
      const n = counts.get(q.call);
      return `${dayHead}<a class="qso raised" href="#/edit/${encodeURIComponent(q.id)}">
        <div class="grow" style="display:flex;flex-direction:column;gap:4px">
          <div class="row" style="gap:8px"><span class="call">${esc(q.call)}</span>${n > 1 ? `<span class="tag again" title="Worked ${n} times">×${n}</span>` : ''}</div>
          <span class="where">${esc(q.qth || q.name || q.grid || '—')}</span>
        </div>
        <div class="right">
          <div class="row" style="gap:6px">${q.band ? `<span class="tag band">${esc(q.band)}</span>` : ''}${q.mode ? `<span class="tag mode">${esc(q.mode)}</span>` : ''}</div>
          <span class="time">${fmtTime(q.datetimeUtc, mode)}</span>
        </div>
        <div class="cells">
          <span class="muted">${esc(mode === 'utc' ? q.datetimeUtc.slice(0, 10) : fmtShortDay(q.datetimeUtc) + (new Date(q.datetimeUtc).getFullYear() === thisYear ? '' : `, ${new Date(q.datetimeUtc).getFullYear()}`))}, ${fmtTime(q.datetimeUtc, mode)}</span>
          <span><b class="mono">${esc(q.call)}</b>${n > 1 ? ` <span class="tag again">×${n}</span>` : ''}</span>
          <span>${esc(q.name)}</span><span>${esc(q.qth)}</span>
          <span>${q.band ? `<span class="tag band">${esc(q.band)}</span>` : ''}</span><span>${q.mode ? `<span class="tag mode">${esc(q.mode)}</span>` : ''}</span>
          <span class="mono">${esc([q.rstSent, q.rstRcvd].filter(Boolean).join(' / '))}</span><span class="mono" style="color:var(--blue-text)">${esc(q.grid)}</span>
          <span class="mono">${me && Number.isFinite(q.lat) && Number.isFinite(q.lon) ? Math.round(distanceMi(me, q)).toLocaleString() : ''}</span>
        </div></a>`;
    }).join('') + (rows.length > 300 ? `<div class="empty quiet">Showing the newest 300 of ${rows.length}. Search to find older contacts.</div>` : '');
  };
  drawList();

  $('#search').addEventListener('input', (e) => { search = e.target.value; drawList(); });
  view.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.f;
    view.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
    drawList();
  }));

  const deleted = sessionStorage.getItem('qsolog-deleted');
  if (deleted) {
    sessionStorage.removeItem('qsolog-deleted');
    const { id, call } = JSON.parse(deleted);
    toast(`Deleted ${call}`, { label: 'Undo', ms: 6000, run: async () => { await restore(db, id); ctx.go('#/'); window.dispatchEvent(new HashChangeEvent('hashchange')); } });
  }
}
