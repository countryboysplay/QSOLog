import { listQsos } from '../qsos.js';
import { greatCirclePoints, distanceMi } from '../geo.js';
import { drawMapImage } from '../mapImage.js';
import { getSettings } from '../settings.js';
import { renderEntry } from './entry.js';
import { homePosition, refreshLocation } from '../location.js';
import { esc, icon, $, toast, fmtTime, fmtShortDay, dayKey, downloadBlob, isDesk } from '../ui.js';

const RANGES = ['Today', 'Activation', 'All time'];
let range = null;

// The latest activation: contacts back from the newest one with no gap over 2 hours.
export function lastActivation(qsos) {
  const sorted = [...qsos].sort((a, b) => (a.datetimeUtc < b.datetimeUtc ? 1 : -1));
  const out = [];
  for (const q of sorted) {
    if (out.length && Date.parse(out[out.length - 1].datetimeUtc) - Date.parse(q.datetimeUtc) > 2 * 36e5) break;
    out.push(q);
  }
  return out;
}

function pick(all, mode) {
  if (range === 'Today') { const d = dayKey(new Date().toISOString(), mode); return all.filter((q) => dayKey(q.datetimeUtc, mode) === d); }
  if (range === 'Activation') return lastActivation(all);
  return all;
}

const topN = (rows, key, n = 3) => {
  const m = new Map();
  for (const r of rows) if (r[key]) m.set(r[key], (m.get(r[key]) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
};

const bars = (entries, cls) => {
  if (!entries.length) return `<div class="bars ${cls}"><span class="quiet" style="font-size:12px">None yet</span></div>`;
  const max = entries[0][1];
  return `<div class="bars ${cls}">${entries.map(([k, n]) => `<div class="bar"><span class="k">${esc(k)}</span><span class="track"><i style="width:${Math.max(6, (n / max) * 100)}%"></i></span><span class="n">${n}</span></div>`).join('')}</div>`;
};

export async function renderMap(ctx) {
  const { db, settings, view } = ctx;
  let all = await listQsos(db);
  const desk = isDesk();
  range ??= desk ? 'All time' : 'Activation';
  view.innerHTML = `
  <div class="screen map-screen">
    <div class="mapwrap">
      <div id="map" role="img" aria-label="Map of contacts with lines from your station"></div>
      <div class="maptop">
        <h1 class="raised">Map</h1>
        <div class="ranges inset" role="group" aria-label="Time range">${RANGES.map((r) => `<button type="button" data-r="${r}" aria-pressed="${r === range}">${r}</button>`).join('')}</div>
      </div>
      <div class="mapnote raised" id="mapnote" hidden></div>
      <button type="button" class="mapbtn raised" id="share" aria-label="Share map as a picture">${icon.share({ size: 22 })}<span class="desk-only">Share map</span></button>
      <button type="button" class="mapbtn raised" id="gps" aria-label="Use my current location">${icon.locate({ size: 22, stroke: '#F2A900' })}</button>
      ${desk ? '<section class="latest raised" aria-labelledby="lt-h"><div class="row" style="justify-content:space-between"><h2 id="lt-h">Latest contacts</h2><a href="#/">Full logbook</a></div><div id="latest"></div></section>' : ''}
    </div>
    <section class="summary raised" id="summary" aria-label="Summary"></section>
    ${desk ? '<div id="strip"></div>' : ''}
  </div>
  <dialog id="share-dlg" aria-labelledby="share-h" style="width:min(640px,calc(100vw - 32px))">
    <form method="dialog">
      <h2 id="share-h" style="font-size:18px">Share map</h2>
      <div class="inset" style="border-radius:14px;overflow:hidden;aspect-ratio:6/5;display:flex;align-items:center;justify-content:center"><span class="muted" id="share-status" role="status"></span><img id="share-img" alt="Your contact map as a picture" style="width:100%;display:block" hidden></div>
      <span class="quiet" id="share-note" style="font-size:12px"></span>
      <div class="grid2"><button type="button" class="btn primary" id="share-go" hidden>Share</button><button type="button" class="btn" id="share-save" disabled>Save picture</button></div>
      <button class="btn" value="close">Close</button>
    </form>
  </dialog>`;

  // Before the map, so the map opens at its final size.
  const offEntry = desk ? await renderEntry({ ...ctx, view: $('#strip', view), onSaved: () => reload() }, null) : null;

  const L = window.L;
  let map = null, layer = null;
  if (L) {
    map = L.map($('#map', view), { zoomControl: false, attributionControl: true, worldCopyJump: true, zoomSnap: desk ? 0.5 : 1 }).setView([39, -96], 3);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, crossOrigin: true, attribution: '© OpenStreetMap contributors' }).addTo(map);
    layer = L.layerGroup().addTo(map);
  }

  const home = () => homePosition(settings);

  const drawLatest = () => {
    const me = home();
    $('#latest', view).innerHTML = all.slice(0, 7).map((q) => {
      const far = me && Number.isFinite(q.lat) && Number.isFinite(q.lon) ? `${Math.round(distanceMi(me, q)).toLocaleString()} mi` : '';
      return `<a href="#/edit/${encodeURIComponent(q.id)}"><span class="grow"><b class="mono">${esc(q.call)}</b><span class="muted">${esc([q.qth || q.name || q.grid, far].filter(Boolean).join(' · ') || '—')}</span></span>
        <span class="side">${q.band || q.mode ? `<span class="tag band">${esc([q.band, q.mode].filter(Boolean).join(' '))}</span>` : ''}<span class="muted">${esc(fmtShortDay(q.datetimeUtc))}, ${fmtTime(q.datetimeUtc, settings.timeDisplay)}</span></span></a>`;
    }).join('') || '<p class="muted">No contacts yet. Log your first one below.</p>';
  };

  const draw = () => {
    if (!$('#summary', view)) return; // the screen was left while data or a location was loading
    if (desk) drawLatest();
    const rows = pick(all, settings.timeDisplay);
    const me = home();
    const placed = rows.filter((q) => Number.isFinite(q.lat) && Number.isFinite(q.lon));
    // stats
    const times = rows.map((q) => Date.parse(q.datetimeUtc));
    const spanH = times.length > 1 ? (Math.max(...times) - Math.min(...times)) / 36e5 : 0;
    const rate = rows.length < 2 ? rows.length : rows.length / Math.max(spanH, 0.25);
    const countries = new Set(rows.map((q) => q.country).filter(Boolean));
    const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
    const stat = (n, label, color) => `<div><b class="mono" style="color:var(${color})">${n.toLocaleString()}</b> ${label}</div>`;
    if (desk) $('#summary', view).innerHTML = stat(rows.length, rows.length === 1 ? 'contact' : 'contacts', '--text')
      + stat(all.filter((q) => q.datetimeUtc >= weekAgo).length, 'this week', '--blue-text')
      + stat(new Set(rows.map((q) => q.state).filter(Boolean)).size, 'states', '--amber')
      + (me && placed.length ? stat(Math.round(Math.max(...placed.map((q) => distanceMi(me, q)))), 'miles farthest', '--text') : '');
    else $('#summary', view).innerHTML = `
      <div class="grid3">
        <div class="stat tile inset"><b>${rows.length}</b><span>Contacts</span></div>
        <div class="stat tile inset"><b style="color:var(--amber)">${rate ? rate.toFixed(1) : '0'}</b><span>Per hour</span></div>
        <div class="stat tile inset"><b style="color:var(--blue-text)">${countries.size}</b><span>Countries</span></div>
      </div>
      <div class="grid2" style="gap:16px">
        <div class="field"><span class="lbl">Bands</span>${bars(topN(rows, 'band'), '')}</div>
        <div class="field"><span class="lbl">Modes</span>${bars(topN(rows, 'mode'), 'modes')}</div>
      </div>`;

    const note = $('#mapnote', view);
    const missing = rows.length - placed.length;
    const msgs = [];
    if (!me) msgs.push('Allow location, or set your grid in Settings, to draw lines from your station.');
    if (missing > 0) msgs.push(`${missing} contact${missing === 1 ? '' : 's'} without a location.`);
    if (!rows.length) msgs.splice(0, msgs.length, range === 'All time' ? 'No contacts to map yet.' : `No contacts ${range === 'Today' ? 'today' : 'in this activation'}.`);
    note.hidden = !msgs.length; note.textContent = msgs.join(' ');

    if (!map) return;
    layer.clearLayers();
    const pts = [];
    for (const q of placed) {
      if (me) L.polyline(greatCirclePoints(me, q, 48), { color: '#4B6F9A', weight: 1.8, opacity: 0.9, interactive: false }).addTo(layer);
    }
    for (const q of placed) {
      pts.push([q.lat, q.lon]);
      L.circleMarker([q.lat, q.lon], { radius: 7, color: '#1F242B', weight: 2, fillColor: '#E67E22', fillOpacity: 1 })
        .bindPopup(`<b>${esc(q.call)}</b>${esc(q.qth || q.grid || '')}${q.band ? ` · ${esc(q.band)} ${esc(q.mode)}` : ''}<br><span class="quiet">${esc(fmtShortDay(q.datetimeUtc))} ${fmtTime(q.datetimeUtc, settings.timeDisplay)}${me ? ` · ${Math.round(distanceMi(me, q)).toLocaleString()} mi` : ''}</span><br><a href="#/edit/${encodeURIComponent(q.id)}">Open contact</a>`)
        .addTo(layer);
    }
    if (me) {
      pts.push([me.lat, me.lon]);
      L.circleMarker([me.lat, me.lon], { radius: 20, stroke: false, fillColor: '#F2A900', fillOpacity: 0.18, interactive: false }).addTo(layer);
      L.circleMarker([me.lat, me.lon], { radius: 8, color: '#1F242B', weight: 3, fillColor: '#F2A900', fillOpacity: 1 }).bindPopup('<b>My station</b>').addTo(layer);
    }
    if (pts.length > 1) map.fitBounds(pts, desk ? { paddingTopLeft: [50, 70], paddingBottomRight: [390, 30], maxZoom: 9 } : { padding: [40, 70], maxZoom: 9 }); // clear of the panels
    else if (pts.length === 1) map.setView(pts[0], 6);
  };

  view.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => {
    range = b.dataset.r;
    view.querySelectorAll('[data-r]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    draw();
  }));

  const locate = (quiet) => refreshLocation(db, { ...settings, useDeviceLocation: true }).then((p) => {
    if (!p) return;
    settings.lastPosition = { lat: p.lat, lon: p.lon, at: p.at }; settings.myGrid = p.grid;
    draw();
    if (!quiet) toast(`You're in ${p.grid}.`);
  }).catch((e) => { if (!quiet) toast(e.message); });
  $('#gps', view).addEventListener('click', () => locate(false));
  if (settings.useDeviceLocation !== false) locate(true);

  // The picture is made first and shared on a second tap: phones only open the share sheet straight from a tap.
  const dlg = $('#share-dlg', view);
  $('#share', view).addEventListener('click', async () => {
    const rows = pick(all, settings.timeDisplay);
    if (!rows.some((q) => Number.isFinite(q.lat) && Number.isFinite(q.lon))) { toast('No contacts with a location to share here. Try All time.'); return; }
    const img = $('#share-img', view), note = $('#share-note', view), status = $('#share-status', view), go = $('#share-go', view), save = $('#share-save', view);
    img.hidden = true; go.hidden = true; save.disabled = true; note.textContent = ''; status.textContent = 'Making your map\u2026';
    dlg.showModal();
    try {
      const { blob, missingTiles, place } = await drawMapImage(rows, home(), settings.myCall);
      if (!dlg.open) return;
      const file = new File([blob], `qsolog-map-${dayKey(new Date().toISOString())}.png`, { type: 'image/png' });
      img.src = URL.createObjectURL(blob); img.hidden = false; status.textContent = '';
      dlg.addEventListener('close', () => URL.revokeObjectURL(img.src), { once: true });
      note.textContent = `Shows ${range === 'All time' ? 'all your contacts' : range === 'Today' ? 'today\u2019s contacts' : 'your last activation'}.${place ? ` Your station is placed at the middle of ${place}, not your exact location.` : ''}${missingTiles ? ' Part of the map background could not load.' : ''}`;
      save.disabled = false; save.onclick = () => downloadBlob(blob, file.name);
      go.hidden = !navigator.canShare?.({ files: [file] });
      go.onclick = () => navigator.share({ files: [file] }).catch((e) => { if (e.name !== 'AbortError') note.textContent = 'Sharing didn\u2019t work here. Save the picture instead.'; });
    } catch { status.textContent = 'Could not make the picture. Close this and try again.'; }
  });

  // The log form shares this settings object, so a callsign synced from another device reaches it too.
  const reload = async () => { Object.assign(settings, await getSettings(db)); all = await listQsos(db); draw(); };
  const onSync = (e) => { if (e.detail.changed) reload(); };
  window.addEventListener('qsolog-sync', onSync);

  draw();
  setTimeout(() => map?.invalidateSize(), 50);
  return () => { window.removeEventListener('qsolog-sync', onSync); offEntry?.(); map?.remove(); map = null; };
}
