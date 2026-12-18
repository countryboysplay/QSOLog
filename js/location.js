import { gridToLatLon, latLonToGrid } from './geo.js';
import { saveSettings } from './settings.js';

// Where "my station" is: the device's last known position, else the grid in Settings.
export function homePosition(settings) {
  const p = settings.lastPosition;
  if (settings.useDeviceLocation !== false && p && Number.isFinite(p.lat) && Number.isFinite(p.lon)) {
    return { lat: p.lat, lon: p.lon, source: 'device' };
  }
  const g = settings.myGrid ? gridToLatLon(settings.myGrid) : null;
  return g ? { ...g, source: 'grid' } : null;
}

export function getDevicePosition({ maxAgeMs = 5 * 60e3, timeoutMs = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Location is not available on this device.')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, at: new Date().toISOString() }),
      (e) => reject(new Error(e.code === 1 ? 'Location permission was denied.' : 'Could not get your location.')),
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: maxAgeMs },
    );
  });
}

// Read the device position, remember it, and keep the station grid in step with it.
export async function refreshLocation(db, settings) {
  if (settings.useDeviceLocation === false) return null;
  const pos = await getDevicePosition();
  const grid = latLonToGrid(pos.lat, pos.lon);
  const patch = { lastPosition: pos, myGrid: grid };
  Object.assign(settings, await saveSettings(db, patch));
  return { ...pos, grid };
}
