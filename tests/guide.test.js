import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spell, PRIVILEGES } from '../js/guide.js';
import { bandForFreq } from '../js/bands.js';

test('spells a callsign in words and Morse', () => {
  assert.deepEqual(spell('k4/a?'), { words: 'Kilo Four Slash Alfa', morse: '–·–   ····–   –··–·   ·–' });
});

test('band limits sit inside their band, and a higher class never loses room', () => {
  const inside = (r, up) => r[0] >= up[0] && r[1] <= up[1];
  const classes = Object.values(PRIVILEGES);
  classes.forEach((rows, i) => rows.forEach(([band, ...parts]) => parts.forEach((r, k) => {
    if (!Array.isArray(r)) return;
    assert.ok(r[0] < r[1] && r.every((f) => bandForFreq(f) === band), `${band} ${r}`);
    const next = classes[i + 1]?.find((x) => x[0] === band);
    if (classes[i + 1]) assert.ok(inside(r, next[k + 1]), `${band} ${r}`);
  })));
});
