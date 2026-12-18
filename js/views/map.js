import { listQsos } from '../qsos.js';
import { greatCirclePoints, distanceKm } from '../geo.js';
import { homePosition, refreshLocation } from '../location.js';
import { esc, icon, $, toast, fmtTime, fmtShortDay, dayKey } from '../ui.js';

const RANGES = ['Today', 'Activation', 'All time'];
let range = 'Activation';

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
  const all = await listQsos(db);
  view.innerHTML = `
  <div class="screen map-screen">
    <div class="mapwrap">
      <div id="map" role="img" aria-label="Map of contacts with lines from your station"></div>
      <div class="maptop">
        <h1 class="raised">Map</h1>
        <div class="ranges inset" role="group" aria-label="Time range">${RANGES.map((r) => `<button type="button" data-r="${r}" aria-pressed="${r === range}">${r}</button>`).join('')}</div>
      </div>
      <div class="mapnote raised" id="mapnote" hidden></div>
      <button type="button" class="mapbtn raised" id="gps" aria-label="Use my current location">${icon.locate({ size: 22, stroke: '#F2A900' })}</button>
    </div>
    <section class="summary raised" id="summary" aria-label="Summary"></section>
  </div>`;

  const L = window.L;
  let map = null, layer = null;
  if (L) {
    map = L.map($('#map', view), { zoomControl: false, attributionControl: true, worldCopyJump: true }).setView([39, -96], 3);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap contributors' }).addTo(map);
    layer = L.layerGroup().addTo(map);
  }

  const home = () => homePosition(settings);

  const draw = () => {
    const rows = pick(all, settings.timeDisplay);
    const me = home();
    const placed = rows.filter((q) => Number.isFinite(q.lat) && Number.isFinite(q.lon));
    // stats
    const times = rows.map((q) => Date.parse(q.datetimeUtc));
    const spanH = times.length > 1 ? (Math.max(...times) - Math.min(...times)) / 36e5 : 0;
    const rate = rows.length < 2 ? rows.length : rows.length / Math.max(spanH, 0.25);
    const countries = new Set(rows.map((q) => q.country).filter(Boolean));
    $('#summary', view).innerHTML = `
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
        .bindPopup(`<b>${esc(q.call)}</b>${esc(q.qth || q.grid || '')}${q.band ? ` · ${esc(q.band)} ${esc(q.mode)}` : ''}<br><span class="quiet">${esc(fmtShortDay(q.datetimeUtc))} ${fmtTime(q.datetimeUtc, settings.timeDisplay)}${me ? ` · ${Math.round(distanceKm(me, q)).toLocaleString()} km` : ''}</span><br><a href="#/edit/${encodeURIComponent(q.id)}">Open contact</a>`)
        .addTo(layer);
    }
    if (me) {
      pts.push([me.lat, me.lon]);
      L.circleMarker([me.lat, me.lon], { radius: 20, stroke: false, fillColor: '#F2A900', fillOpacity: 0.18, interactive: false }).addTo(layer);
      L.circleMarker([me.lat, me.lon], { radius: 8, color: '#1F242B', weight: 3, fillColor: '#F2A900', fillOpacity: 1 }).bindPopup('<b>My station</b>').addTo(layer);
    }
    if (pts.length > 1) map.fitBounds(pts, { padding: [40, 70], maxZoom: 9 });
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

  draw();
  setTimeout(() => map?.invalidateSize(), 50);
  return () => { map?.remove(); };
}
