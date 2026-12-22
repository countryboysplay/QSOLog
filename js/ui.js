export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const svg = (d, { size = 24, stroke = 'currentColor', width = 2 } = {}) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const icon = {
  list: (o) => svg('<path d="M4 5h16M4 12h16M4 19h10"/>', o),
  plus: (o) => svg('<path d="M12 5v14M5 12h14"/>', o),
  map: (o) => svg('<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>', o),
  gear: (o) => svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>', o),
  book: (o) => svg('<path d="M12 6c-2-1.5-5-2-9-2v14c4 0 7 .5 9 2 2-1.5 5-2 9-2V4c-4 0-7 .5-9 2zM12 6v14"/>', o),
  search: (o) => svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', o),
  back: (o) => svg('<path d="m15 18-6-6 6-6"/>', o),
  warn: (o) => svg('<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>', o),
  locate: (o) => svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>', o),
  download: (o) => svg('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', o),
  upload: (o) => svg('<path d="M12 15V4M7 9l5-5 5 5M5 20h14"/>', o),
  share: (o) => svg('<path d="M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1"/>', o),
  trash: (o) => svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', o),
};

// Same width as the desktop block in app.css.
export const deskQuery = '(min-width: 1200px)';
export const isDesk = () => matchMedia(deskQuery).matches;

export function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

let toastTimer;
export function toast(message, action) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const el = document.createElement('div');
  el.className = 'toast raised';
  el.setAttribute('role', 'status');
  el.innerHTML = `<span class="grow">${esc(message)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  if (action) el.querySelector('button').onclick = () => { el.remove(); action.run(); };
  document.body.append(el);
  toastTimer = setTimeout(() => el.remove(), action?.ms ?? 4000);
}

export const pad = (n) => String(n).padStart(2, '0');

// Times are stored in UTC (the ham logging standard) and shown in the device's time zone
// unless the user picks UTC in Settings.
export const fmtTime = (iso, mode = 'local') => {
  const d = new Date(iso);
  if (mode === 'utc') return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}Z`;
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
};
export const fmtDay = (iso, mode = 'local') => new Date(iso).toLocaleDateString('en-US', { ...(mode === 'utc' ? { timeZone: 'UTC' } : {}), weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
export const fmtShortDay = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
export const localDayKey = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const dayKey = (iso, mode = 'local') => (mode === 'utc' ? String(iso).slice(0, 10) : localDayKey(iso));
// <input type="datetime-local"> holds device-local wall time.
export const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${localDayKey(iso)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const fromLocalInput = (v) => (v ? new Date(v).toISOString() : new Date().toISOString());
export const zoneName = () => { try { return new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value || 'local'; } catch { return 'local'; } };
export const daysAgo = (iso) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 864e5) : null);
