import { spell, ALPHABET, Q_CODES, SIGNALS, MORSE_SHORT, WORDS, CALLING, PRIVILEGES, PRIVILEGE_NOTES } from '../guide.js';
import { esc, icon, $, $$, isDesk } from '../ui.js';

let cls = 'Technician';

const list = (rows, wide = '') => `<dl class="terms ${wide}">${rows.map(([k, v]) => `<div data-row><dt class="mono">${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
const range = (r) => (Array.isArray(r) ? `${r[0].toFixed(3)}–${r[1].toFixed(3)}` : r);

export async function renderGuide({ settings, view }) {
  const my = settings.myCall || 'K4ABC';
  const say = [
    ['Listen', 'Listen for a minute. Then ask: “Is this frequency in use? This is ' + my + '.”'],
    ['Call', `“CQ CQ CQ, this is ${my}, ${spell(my).words}, calling CQ and standing by.”`],
    ['Answer', `Say their callsign once, then yours: “W1AW, this is ${my}, ${spell(my).words}.”`],
    ['Exchange', '“Thanks for the call. You’re 59 in Dayton, Ohio. My name is Sam. Back to you.” Use your own city and name.'],
    ['Repeater', `“${my}, listening.” Leave a short pause before you talk so others can break in.`],
    ['Finish', `“73, this is ${my}, clear.”`],
    ['Identify', 'US rule: give your callsign at least every 10 minutes, and at the end of the contact.'],
  ];
  const cards = [
    ['Q codes', list(Q_CODES)],
    ['Your first contact', list(say, 'wide')],
    ['Spell a callsign', `<div class="field" data-row><label class="lbl" for="sp">Callsign or word</label><input id="sp" class="input mono" value="${esc(my)}" autocomplete="off" autocapitalize="characters" spellcheck="false">
      <output for="sp" id="sp-out" style="display:flex;flex-direction:column;gap:7px"></output></div>${list(ALPHABET)}`],
    ['Where you can transmit (US)', `<div data-row style="display:flex;flex-direction:column;gap:12px"><div class="grid3" role="group" aria-label="License class">${Object.keys(PRIVILEGES).map((c) => `<button type="button" class="seg" data-cls="${c}">${c}</button>`).join('')}</div><div id="priv"></div></div>`],
    ['Signal reports', list(SIGNALS)],
    ['Useful frequencies (MHz)', `${list(CALLING, 'wide')}<span class="quiet" style="font-size:12px">These are customs, not rules. Check that your license covers the frequency.</span>`],
    ['Words you’ll hear', list(WORDS, 'wide')],
    ['Morse shorthand', list(MORSE_SHORT)],
  ];
  const startOpen = (i) => isDesk() || i === 0;
  view.innerHTML = `
  <div class="screen settings guide">
    <h1 style="font-size:26px">Guide</h1>
    <label class="search inset">${icon.search({ size: 20, stroke: '#9AA0A6' })}<span class="sr-only">Search the guide</span><input id="gq" type="search" placeholder="Search, like QRM or repeater" autocomplete="off" spellcheck="false"></label>
    ${cards.map(([h, body], i) => `<details class="card raised"${startOpen(i) ? ' open' : ''}><summary><h2>${h}</h2></summary>${body}</details>`).join('')}
    <p class="footer" id="gnone" role="status"></p>
  </div>`;

  const el = (s) => $(s, view);
  const drawSpell = () => {
    const { words, morse } = spell(el('#sp').value);
    el('#sp-out').innerHTML = `<b>${esc(words)}</b><span class="mono" style="white-space:pre-wrap;color:var(--blue-text)">${esc(morse)}</span>`;
  };
  const drawClass = () => {
    $$('[data-cls]', view).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cls === cls)));
    el('#priv').innerHTML = `<table class="bands"><thead><tr><th scope="col">Band</th><th scope="col">Morse, digital</th><th scope="col">Voice</th></tr></thead>
      <tbody>${PRIVILEGES[cls].map(([b, cw, voice]) => `<tr><th scope="row" class="mono">${b}</th><td class="mono">${range(cw)}</td><td class="mono">${range(voice)}</td></tr>`).join('')}</tbody></table>
      <p class="quiet" style="font-size:12px;margin:12px 0 0">In MHz. Morse is also allowed in the voice parts. The bottom 0.1 MHz of 6 m and 2 m is Morse only. ${PRIVILEGE_NOTES[cls]} From FCC rules 97.301 to 97.313, read December 2026. There are more bands above 70 cm.</p>`;
  };
  el('#sp').addEventListener('input', drawSpell);
  $$('[data-cls]', view).forEach((b) => b.addEventListener('click', () => { cls = b.dataset.cls; drawClass(); }));
  el('#gq').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    let any = false;
    $$('details', view).forEach((d, i) => {
      const title = d.querySelector('h2').textContent.toLowerCase().includes(q);
      let hits = 0;
      $$('[data-row]', d).forEach((r) => { r.hidden = !(title || r.textContent.toLowerCase().includes(q)); hits += !r.hidden; });
      d.hidden = !hits; d.open = q ? hits > 0 : startOpen(i); any ||= hits > 0;
    });
    el('#gnone').textContent = any ? '' : 'Nothing in the guide matches that.';
  });
  drawSpell(); drawClass();
}
