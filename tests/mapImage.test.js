import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitView, project, sharedHome } from '../js/mapImage.js';

const inside = (pts, w, h) => {
  const v = fitView(pts, w, h);
  for (const p of pts) {
    const [x, y] = project(p);
    const px = (x - v.cx) * v.scale + w / 2, py = (y - v.cy) * v.scale + h / 2;
    assert.ok(px >= 0 && px <= w && py >= 0 && py <= h, `${p} lands at ${px},${py}`);
  }
  return v;
};

test('every point fits: across the US, one point, across the date line, far north and south', () => {
  inside([[47.6, -122.3], [43.7, -70.3], [27.9, -82.5]], 1200, 820);
  const one = inside([[37.5, -87]], 1200, 820);
  assert.equal(one.scale, 256 * 2 ** 10);
  inside([[37.5, -87], [35.7, -220.3]], 1200, 820);
  inside([[78, 15], [-77, 166]], 1200, 820);
});

test('the shared station position is the middle of town at home, the grid square elsewhere', () => {
  assert.deepEqual(sharedHome({ lat: 37.8, lon: -87.3 }), { lat: 37.7578, lon: -87.1183, place: 'Owensboro' });
  assert.deepEqual(sharedHome({ lat: 36.17, lon: -86.78 }), { lat: 36.5, lon: -87, place: 'its grid square' }); // Nashville
  assert.equal(sharedHome(null), null);
});
