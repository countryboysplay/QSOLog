import { greatCirclePoints, gridToLatLon, latLonToGrid, distanceMi } from './geo.js';
import { fmtShortDay } from './ui.js';

// Draws the contact map as a picture for sharing.
const W = 1200, MAP_H = 820, H = 1000, PAD = 70;
const MAX_ZOOM = 10; // tells local contacts apart, but a pin still covers over half a mile

// [lat, lon] to 0..1 on the web map square. x may leave 0..1 for lines that cross the date line.
export const project = ([lat, lon]) => {
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return [(lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
};

// Centre and scale (pixels per world width) that show every point inside w x h.
export function fitView(points, w, h, pad = PAD) {
  const xy = points.map(project);
  const xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.max(h, Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0), 256 * 2 ** MAX_ZOOM));
  const half = h / 2 / scale;
  return { scale, cx: (x0 + x1) / 2, cy: Math.max(half, Math.min(1 - half, (y0 + y1) / 2)) };
}

// The picture never shows the exact station position: at home it is the middle of town, and when
// operating elsewhere the middle of the 4-character grid square.
const TOWN = { lat: 37.7578, lon: -87.1183, place: 'Owensboro' };
export function sharedHome(me) {
  if (!me) return null;
  if (distanceMi(me, TOWN) <= 25) return TOWN;
  return { ...gridToLatLon(latLonToGrid(me.lat, me.lon).slice(0, 4)), place: 'its grid square' };
}

function loadTile(z, x, y) {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(null), 10000);
    img.crossOrigin = 'anonymous'; // without this the finished picture can't be read back
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  });
}

// Same dark look as .leaflet-tile-pane in app.css; Safari's canvas has no filter support to do it for us.
function darken(ctx) {
  const im = ctx.getImageData(0, 0, W, MAP_H), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = 255 - d[i], g = 255 - d[i + 1], b = 255 - d[i + 2];
    const c = [-0.574 * r + 1.43 * g + 0.144 * b, 0.426 * r + 0.43 * g + 0.144 * b, 0.426 * r + 1.43 * g - 0.856 * b]
      .map((v) => (Math.max(0, Math.min(255, v)) * 0.82 - 127.5) * 0.88 + 127.5);
    const grey = 0.4 * (0.213 * c[0] + 0.715 * c[1] + 0.072 * c[2]);
    for (let k = 0; k < 3; k++) d[i + k] = grey + 0.6 * c[k];
  }
  ctx.putImageData(im, 0, 0);
}

// rows: contacts to show, at least one with a location. Returns { blob, missingTiles, place }.
export async function drawMapImage(rows, exactHome, myCall) {
  const me = sharedHome(exactHome);
  const placed = rows.filter((q) => Number.isFinite(q.lat) && Number.isFinite(q.lon));
  const lines = placed.map((q) => (me ? greatCirclePoints(me, q, 48) : [[q.lat, q.lon]]));
  const view = fitView([...(me ? [[me.lat, me.lon]] : []), ...lines.flat()], W, MAP_H);
  const at = (p) => { const [x, y] = project(p); return [(x - view.cx) * view.scale + W / 2, (y - view.cy) * view.scale + MAP_H / 2]; };

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#F2EFE9'; ctx.fillRect(0, 0, W, MAP_H); // map paper, so a missing tile darkens like the rest

  const z = Math.max(0, Math.min(MAX_ZOOM, Math.round(Math.log2(view.scale / 256))));
  const n = 2 ** z, size = view.scale / n;
  const left = view.cx * n - W / 2 / size, top = view.cy * n - MAP_H / 2 / size;
  const jobs = [];
  for (let y = Math.max(0, Math.floor(top)); y < Math.min(n, top + MAP_H / size); y++) {
    for (let x = Math.floor(left); x < left + W / size; x++) {
      jobs.push(loadTile(z, ((x % n) + n) % n, y).then((img) => {
        // Half a pixel of overlap hides the seams between scaled tiles.
        if (img) ctx.drawImage(img, (x - left) * size, (y - top) * size, size + 0.5, size + 0.5);
        return !!img;
      }));
    }
  }
  const [loaded] = await Promise.all([Promise.all(jobs),
    ...['700 60px Inter', '500 24px Inter', '700 44px "JetBrains Mono"'].map((f) => document.fonts.load(f).catch(() => {}))]);
  darken(ctx);

  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, MAP_H); ctx.clip();
  ctx.strokeStyle = '#76A9D5'; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.globalAlpha = 0.85;
  for (const line of lines) { ctx.beginPath(); for (const p of line) ctx.lineTo(...at(p)); ctx.stroke(); }
  ctx.globalAlpha = 1;
  const dot = (p, r, fill, edge) => { ctx.beginPath(); ctx.arc(...at(p), r, 0, 7); ctx.fillStyle = fill; ctx.fill(); if (edge) { ctx.lineWidth = edge; ctx.strokeStyle = '#1F242B'; ctx.stroke(); } };
  for (const line of lines) dot(line[line.length - 1], 9, '#E67E22', 3);
  if (me) { dot([me.lat, me.lon], 26, 'rgba(242,169,0,.22)'); dot([me.lat, me.lon], 11, '#F2A900', 4); }
  ctx.font = '500 16px Inter, sans-serif';
  const credit = '© OpenStreetMap contributors', cw = ctx.measureText(credit).width;
  ctx.fillStyle = 'rgba(31,36,43,.8)'; ctx.fillRect(W - cw - 20, MAP_H - 30, cw + 20, 30);
  ctx.fillStyle = '#BFC3C8'; ctx.fillText(credit, W - cw - 10, MAP_H - 10);
  ctx.restore();

  // caption
  ctx.fillStyle = '#2E2E2E'; ctx.fillRect(0, MAP_H, W, H - MAP_H);
  ctx.fillStyle = '#F2A900'; ctx.fillRect(0, MAP_H, W, 4);
  ctx.font = '700 60px "JetBrains Mono", monospace'; ctx.fillText(myCall || 'My contacts', 44, MAP_H + 92, 520);
  const days = rows.map((q) => q.datetimeUtc).sort();
  const first = fmtShortDay(days[0]), last = fmtShortDay(days[days.length - 1]);
  ctx.fillStyle = '#BFC3C8'; ctx.font = '500 24px Inter, sans-serif';
  ctx.fillText(`${first === last ? first : `${first} to ${last}`}, ${new Date(days[days.length - 1]).getFullYear()} · QSOLog`, 44, MAP_H + 138, 520);
  const states = new Set(rows.map((q) => q.state).filter(Boolean)).size;
  const far = me ? Math.round(Math.max(...placed.map((q) => distanceMi(exactHome, q)))) : null;
  const stats = [[rows.length, rows.length === 1 ? 'contact' : 'contacts', '#F2F2F2'], ...(states ? [[states, states === 1 ? 'state' : 'states', '#76A9D5']] : []), ...(far !== null ? [[far.toLocaleString('en-US'), 'miles farthest', '#F2A900']] : [])];
  ctx.textAlign = 'center';
  stats.forEach(([v, label, color], i) => {
    const x = W - 44 - 95 - (stats.length - 1 - i) * 195;
    ctx.fillStyle = color; ctx.font = '700 44px "JetBrains Mono", monospace'; ctx.fillText(String(v), x, MAP_H + 90);
    ctx.fillStyle = '#BFC3C8'; ctx.font = '500 22px Inter, sans-serif'; ctx.fillText(label, x, MAP_H + 134);
  });

  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  if (!blob) throw new Error('Could not make the picture.');
  return { blob, missingTiles: loaded.filter((ok) => !ok).length, place: me?.place };
}
