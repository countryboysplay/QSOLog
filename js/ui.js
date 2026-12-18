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
  search: (o) => svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', o),
  back: (o) => svg('<path d="m15 18-6-6 6-6"/>', o),
  warn: (o) => svg('<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>', o),
  locate: (o) => svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>', o),
  download: (o) => svg('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', o),
  upload: (o) => svg('<path d="M12 15V4M7 9l5-5 5 5M5 20h14"/>', o),
  trash: (o) => svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', o),
};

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
export const fmtTime = (iso) => { const d = new Date(iso); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}Z`; };
export const fmtDay = (iso) => new Date(iso).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
export const fmtShortDay = (iso) => new Date(iso).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
// datetime-local value in UTC <-> ISO
export const toLocalInput = (iso) => (iso ? iso.slice(0, 16) : '');
export const fromLocalInput = (v) => (v ? new Date(v + ':00Z').toISOString() : new Date().toISOString());
export const daysAgo = (iso) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 864e5) : null);
