// Amateur bands (MHz). Order matters only for lookup.
export const BANDS = [
  ['160m', 1.8, 2.0], ['80m', 3.5, 4.0], ['60m', 5.33, 5.41], ['40m', 7.0, 7.3],
  ['30m', 10.1, 10.15], ['20m', 14.0, 14.35], ['17m', 18.068, 18.168], ['15m', 21.0, 21.45],
  ['12m', 24.89, 24.99], ['10m', 28.0, 29.7], ['6m', 50, 54], ['2m', 144, 148],
  ['1.25m', 222, 225], ['70cm', 420, 450],
];

export const BAND_NAMES = BANDS.map((b) => b[0]);
export const MODES = ['SSB', 'FM', 'CW', 'FT8', 'FT4', 'AM', 'RTTY', 'DIGI'];

export function bandForFreq(mhz) {
  const f = Number(mhz);
  if (!Number.isFinite(f)) return null;
  const hit = BANDS.find(([, lo, hi]) => f >= lo && f <= hi);
  return hit ? hit[0] : null;
}

export function defaultRst(mode) {
  return mode === 'CW' || mode === 'RTTY' ? '599' : mode === 'FT8' || mode === 'FT4' ? '-10' : '59';
}
