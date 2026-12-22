import { openDB } from './db.js';
import { getSettings, saveSettings } from './settings.js';
import { requestSync, status } from './sync.js';
import { icon, toast, $, esc, isDesk, deskQuery, fmtTime, fmtShortDay, dayKey } from './ui.js';
import { renderLogbook } from './views/logbook.js';
import { renderEntry } from './views/entry.js';
import { renderMap } from './views/map.js';
import { renderGuide } from './views/guide.js';
import { renderSettings } from './views/settings.js';

export { VERSION } from './version.js';
const state = { db: null, cleanup: null };
export const app = state;

const NAV = [
  { href: '#/', label: 'Logbook', icon: icon.list, key: 'log' },
  { href: '#/new', label: 'Log contact', icon: icon.plus, key: 'new', add: true },
  { href: '#/map', label: 'Map', icon: icon.map, key: 'map' },
  { href: '#/guide', label: 'Guide', icon: icon.book, key: 'guide' },
  { href: '#/settings', label: 'Settings', icon: icon.gear, key: 'settings' },
];

// Backup state in the desktop header.
async function drawHeader() {
  const box = $('#nav-side');
  if (!box) return;
  const { sync, myCall, myGrid, timeDisplay } = await getSettings(state.db);
  let text = 'Sign in to back up', cls = 'off';
  if (sync) {
    const at = sync.at && `${dayKey(sync.at) === dayKey(new Date().toISOString()) ? '' : `${fmtShortDay(sync.at)}, `}${fmtTime(sync.at, timeDisplay)}`;
    if (status.signedOut) text = 'Backup paused: sign in again';
    else if (status.busy) text = 'Backing up\u2026';
    else if (status.error) text = at ? `Last backed up ${at}` : 'Not backed up yet';
    else { text = at ? `Backed up ${at}` : 'Not backed up yet'; cls = at ? '' : 'off'; }
  }
  box.innerHTML = `<a href="#/settings" class="status-dot ${cls}"><i></i>${esc(text)}</a>
    <a href="#/settings" class="callchip inset" aria-label="Station settings">${esc(myCall || 'SET CALL')}${myGrid ? ` <span>${esc(myGrid)}</span>` : ''}</a>`;
}

function renderNav(active) {
  const nav = $('#nav');
  document.body.dataset.page = active;
  if (isDesk()) {
    nav.hidden = false;
    nav.innerHTML = `<img class="brand" src="assets/logo-horizontal.svg" alt="QSOLog, amateur radio logbook">
      ${['map', 'log', 'guide', 'settings'].map((k) => NAV.find((n) => n.key === k)).map((n) => `<a href="${n.href}"${n.key === active ? ' class="inset" aria-current="page"' : ''}>${n.icon({ size: 20 })}${n.label}</a>`).join('')}
      <div id="nav-side"></div>`;
    drawHeader();
    return;
  }
  nav.hidden = active === 'new' || active === 'edit';
  nav.innerHTML = NAV.map((n) => n.add
    ? `<a href="${n.href}" class="add" aria-label="${n.label}" style="display:flex;align-items:center;justify-content:center;min-width:0">${icon.plus({ size: 28, stroke: '#2E2E2E', width: 2.6 })}</a>`
    : `<a href="${n.href}"${n.key === active ? ' aria-current="page"' : ''}>${n.icon()}${n.label}</a>`).join('');
}

async function route() {
  if (state.cleanup) { try { state.cleanup(); } catch { /* ignore */ } state.cleanup = null; }
  // On a computer the map is the home screen and holds the log form.
  const hash = isDesk() && ['', '#/new'].includes(location.hash) ? '#/map' : location.hash || '#/';
  const view = $('#view');
  const ctx = { db: state.db, settings: await getSettings(state.db), view, go: (h) => { location.hash = h; } };
  let m;
  if ((m = hash.match(/^#\/edit\/(.+)$/))) { renderNav('edit'); state.cleanup = await renderEntry(ctx, decodeURIComponent(m[1])); }
  else if (hash === '#/new') { renderNav('new'); state.cleanup = await renderEntry(ctx, null); }
  else if (hash === '#/map') { renderNav('map'); state.cleanup = await renderMap(ctx); }
  else if (hash === '#/guide') { renderNav('guide'); state.cleanup = await renderGuide(ctx); }
  else if (hash === '#/settings') { renderNav('settings'); state.cleanup = await renderSettings(ctx); }
  else { renderNav('log'); state.cleanup = await renderLogbook(ctx); }
  window.scrollTo(0, 0);
}

// Back up after every contact change, on opening the app, and when the network or the app comes back.
function autoSync() {
  const run = () => requestSync(state.db);
  state.db.onWrite = run;
  window.addEventListener('online', run);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
  window.addEventListener('qsolog-sync', (e) => {
    drawHeader();
    // Show contacts that came from another device, but never redraw under someone who is typing.
    if (e.detail.changed && document.body.dataset.page === 'log' && document.activeElement?.tagName !== 'INPUT') route();
  });
  run();
}

function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offer = (w) => toast('A new version of QSOLog is ready.', { label: 'Refresh', ms: 20000, run: () => w.postMessage('skip-waiting') });
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
    });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
}

async function start() {
  try {
    state.db = await openDB();
  } catch (e) {
    $('#view').innerHTML = `<div class="screen"><div class="empty"><h1>Storage unavailable</h1><p>This browser blocked on-device storage (private browsing can do this). QSOLog needs it to keep your log.</p></div></div>`;
    return;
  }
  window.addEventListener('hashchange', route);
  // Switch layouts when the window crosses the desktop width, unless a contact is being typed.
  matchMedia(deskQuery).addEventListener('change', () => { if (!$('#call')?.value) route(); });
  await route();
  autoSync();
  registerSW();
}

start();
