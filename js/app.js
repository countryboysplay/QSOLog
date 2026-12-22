import { openDB } from './db.js';
import { getSettings, saveSettings } from './settings.js';
import { requestSync } from './sync.js';
import { icon, toast, $ } from './ui.js';
import { renderLogbook } from './views/logbook.js';
import { renderEntry } from './views/entry.js';
import { renderMap } from './views/map.js';
import { renderSettings } from './views/settings.js';

export { VERSION } from './version.js';
const state = { db: null, cleanup: null };
export const app = state;

const NAV = [
  { href: '#/', label: 'Logbook', icon: icon.list, key: 'log' },
  { href: '#/new', label: 'Log contact', icon: icon.plus, key: 'new', add: true },
  { href: '#/map', label: 'Map', icon: icon.map, key: 'map' },
  { href: '#/settings', label: 'Settings', icon: icon.gear, key: 'settings' },
];

function renderNav(active) {
  const nav = $('#nav');
  nav.hidden = active === 'new' || active === 'edit';
  nav.innerHTML = NAV.map((n) => n.add
    ? `<a href="${n.href}" class="add" aria-label="${n.label}" style="display:flex;align-items:center;justify-content:center;min-width:0">${icon.plus({ size: 28, stroke: '#2E2E2E', width: 2.6 })}</a>`
    : `<a href="${n.href}"${n.key === active ? ' aria-current="page"' : ''}>${n.icon()}${n.label}</a>`).join('');
}

async function route() {
  if (state.cleanup) { try { state.cleanup(); } catch { /* ignore */ } state.cleanup = null; }
  const hash = location.hash || '#/';
  const view = $('#view');
  const ctx = { db: state.db, settings: await getSettings(state.db), view, go: (h) => { location.hash = h; } };
  let m;
  if ((m = hash.match(/^#\/edit\/(.+)$/))) { renderNav('edit'); state.cleanup = await renderEntry(ctx, decodeURIComponent(m[1])); }
  else if (hash === '#/new') { renderNav('new'); state.cleanup = await renderEntry(ctx, null); }
  else if (hash === '#/map') { renderNav('map'); state.cleanup = await renderMap(ctx); }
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
    // Show contacts that came from another device, but never redraw under someone who is typing.
    if (e.detail.changed && ['', '#/', '#/map'].includes(location.hash) && document.activeElement?.tagName !== 'INPUT') route();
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
  await route();
  autoSync();
  registerSW();
}

start();
