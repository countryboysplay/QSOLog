import { getSettings, saveSettings } from '../settings.js';
import { exportBackup, previewImport, importBackup } from '../backupStore.js';
import { exportFilename } from '../backup.js';
import { isHamqthKey } from '../lookup.js';
import { gridToLatLon } from '../geo.js';
import { refreshLocation } from '../location.js';
import { signIn, signOut, requestSync, pendingCount, status } from '../sync.js';
import { esc, icon, $, toast, daysAgo, zoneName, downloadBlob } from '../ui.js';
import { VERSION } from '../version.js';

let onSync = null;

export async function renderSettings(ctx) {
  const { db, view } = ctx;
  let settings = ctx.settings;
  const all = (await db.getAll('qsos')).filter((q) => !q.deleted);
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted().catch(() => false) : false;
  const age = daysAgo(settings.lastExportAt);
  let pending = null;
  const dev = settings.useDeviceLocation !== false;

  view.innerHTML = `
  <div class="screen settings">
    <h1 style="font-size:26px">Settings</h1>

    <section class="card raised" aria-labelledby="st-h">
      <h2 id="st-h">Station</h2>
      <div class="grid2">
        <div class="field"><label class="lbl" for="mycall">My callsign</label><input id="mycall" class="input mono" value="${esc(settings.myCall)}" placeholder="Your call" autocapitalize="characters" autocomplete="off" spellcheck="false" style="color:var(--amber);font-weight:700"></div>
        <div class="field"><label class="lbl" for="mygrid">My grid</label><input id="mygrid" class="input mono" value="${esc(settings.myGrid)}" placeholder="EM67" autocomplete="off" spellcheck="false"${dev ? ' readonly aria-describedby="grid-note"' : ''}></div>
      </div>
      <div class="row">
        <div class="grow" style="display:flex;flex-direction:column;gap:3px">
          <span style="font-weight:600;font-size:14px" id="loc-h">Use this device's location</span>
          <span class="muted" style="font-size:12px" id="grid-note">${dev ? (settings.lastPosition ? `Grid follows GPS · updated ${esc(new Date(settings.lastPosition.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}` : 'Grid follows GPS once you allow location') : 'Type your grid above'}</span>
        </div>
        <button type="button" class="switch inset" role="switch" id="devloc" aria-checked="${dev}" aria-labelledby="loc-h"><span></span></button>
      </div>
      ${dev ? `<button type="button" class="btn" id="gps">${icon.locate({ size: 18, stroke: '#F2A900' })}Update location now</button>` : ''}
    </section>

    <section class="card raised" aria-labelledby="tm-h">
      <h2 id="tm-h">Time</h2>
      <div class="grid2" role="group" aria-labelledby="tm-h">
        <button type="button" class="seg" data-tz="local" aria-pressed="${settings.timeDisplay !== 'utc'}">Local (${esc(zoneName())})</button>
        <button type="button" class="seg" data-tz="utc" aria-pressed="${settings.timeDisplay === 'utc'}">UTC</button>
      </div>
      <span class="quiet" style="font-size:12px">Contacts are always saved in UTC for log exchanges; this only changes how times are shown and entered.</span>
    </section>

    <section class="card raised" aria-labelledby="lk-h">
      <div class="row">
        <div class="grow" style="display:flex;flex-direction:column;gap:3px">
          <h2 id="lk-h">Callsign lookup</h2>
          <span class="muted" style="font-size:13px">Fill in name, QTH and grid from the callsign</span>
        </div>
        <button type="button" class="switch inset" role="switch" id="lookup" aria-checked="${settings.lookupEnabled}" aria-labelledby="lk-h"><span></span></button>
      </div>
      <div class="field"><label class="lbl" for="hq-key">HamQTH API key</label><input id="hq-key" class="input mono" type="password" value="${esc(settings.hamqthKey)}" placeholder="hqk_…" autocomplete="off" aria-describedby="hq-note"></div>
      <span class="quiet" style="font-size:12px" id="hq-note">For calls outside the US. Without a key they get only the country and a rough map position. <a href="https://www.hamqth.com/" target="_blank" rel="noopener">Register free on HamQTH</a>, make a key under Apps and API keys, and paste it here on each device.</span>
    </section>

    <section class="card raised" aria-labelledby="sv-h">
      <h2 id="sv-h">Server backup</h2>
      <div id="server" style="display:flex;flex-direction:column;gap:12px"></div>
    </section>

    <section class="card raised" aria-labelledby="bk-h">
      <div class="row" style="justify-content:space-between;align-items:baseline">
        <h2 id="bk-h">Backup file</h2>
        <span style="font-size:12px;font-weight:600;color:${!settings.sync && (age === null || age >= 7) ? 'var(--orange)' : 'var(--text-2)'}">${age === null ? 'Never exported' : age === 0 ? 'Exported today' : `Last export ${age} day${age === 1 ? '' : 's'} ago`}</span>
      </div>
      <div class="grid2">
        <button type="button" class="btn primary" id="export">${icon.download({ size: 18, stroke: '#2E2E2E', width: 2.4 })}Export JSON</button>
        <button type="button" class="btn" id="import">${icon.upload({ size: 18, stroke: '#76A9D5', width: 2.4 })}Import JSON</button>
      </div>
      <input type="file" id="file" accept="application/json,.json" hidden>
      <div id="preview"></div>
    </section>

    <section class="card raised" aria-labelledby="sg-h">
      <h2 id="sg-h">Storage</h2>
      <div class="kv"><span class="muted">Contacts on this device</span><b class="mono">${all.length}</b></div>
      <div class="kv"><span class="muted">Protected from clearing</span><b style="color:${persisted ? 'var(--ok)' : 'var(--text-2)'}">${persisted ? 'Yes' : 'Not yet'}</b></div>
      ${persisted ? '' : '<span class="quiet" style="font-size:12px">On iPhone, add QSOLog to your Home Screen so Safari keeps your log. Sign in to your server or export a backup regularly either way.</span>'}
      <button type="button" class="btn danger" id="erase">Erase all data…</button>
    </section>

    <p class="footer">QSOLog v${VERSION} · Lookups by <a href="https://hamdb.org/" target="_blank" rel="noopener">HamDB</a> and <a href="https://www.hamqth.com/" target="_blank" rel="noopener">HamQTH</a> · Map © OpenStreetMap contributors</p>
  </div>
  <dialog id="erase-dlg" aria-labelledby="er-h">
    <form method="dialog">
      <h2 id="er-h" style="color:var(--orange);font-size:18px">Erase all data?</h2>
      <p class="muted" style="margin:0">This deletes all ${all.length} contacts and settings from this device. It can't be undone. <span id="erase-note"></span></p>
      <label class="lbl" for="erase-word">Type ERASE to confirm</label>
      <input id="erase-word" class="input mono" autocomplete="off" autocapitalize="characters">
      <div class="grid2"><button value="cancel" class="btn">Cancel</button><button value="ok" class="btn danger" id="erase-ok" disabled>Erase</button></div>
    </form>
  </dialog>`;

  const el = (s) => $(s, view);
  const save = async (patch) => { settings = await saveSettings(db, patch); ctx.settings = settings; };

  el('#mycall').addEventListener('change', (e) => { save({ myCall: e.target.value }).then(() => { e.target.value = settings.myCall; toast('Callsign saved.'); requestSync(db); }); });
  el('#mygrid').addEventListener('change', (e) => {
    const g = e.target.value.trim();
    if (g && !gridToLatLon(g)) { toast('That grid square doesn\u2019t look right (like EM67 or EM67kr).'); return; }
    save({ myGrid: g }).then(() => toast('Grid saved.'));
  });
  el('#gps')?.addEventListener('click', async () => {
    try { const p = await refreshLocation(db, settings); ctx.settings = settings; toast(`Grid set to ${p.grid}.`); renderSettings(ctx); }
    catch (e) { toast(e.message); }
  });
  el('#devloc').addEventListener('click', async (e) => {
    const on = e.currentTarget.getAttribute('aria-checked') !== 'true';
    await save({ useDeviceLocation: on });
    if (on) { try { await refreshLocation(db, settings); ctx.settings = settings; } catch (err) { toast(err.message); } }
    renderSettings(ctx);
  });
  view.querySelectorAll('[data-tz]').forEach((b) => b.addEventListener('click', async () => {
    await save({ timeDisplay: b.dataset.tz });
    view.querySelectorAll('[data-tz]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));
  el('#lookup').addEventListener('click', async (e) => {
    const on = e.currentTarget.getAttribute('aria-checked') !== 'true';
    e.currentTarget.setAttribute('aria-checked', String(on));
    await save({ lookupEnabled: on });
  });
  el('#hq-key').addEventListener('change', (e) => {
    const k = e.target.value.trim();
    if (k && !isHamqthKey(k)) { toast('That isn\u2019t a HamQTH key. Copy the whole key, starting with hqk_.'); return; }
    save({ hamqthKey: k }).then(() => toast(k ? 'HamQTH key saved.' : 'HamQTH key removed.'));
  });

  const drawServer = async () => {
    const { sync } = await getSettings(db);
    const waiting = await pendingCount(db);
    const box = el('#server');
    if (!box) return;
    if (!sync || status.signedOut) {
      if (el('#signin')) return; // keep what is being typed
      box.innerHTML = `
        <span class="muted" style="font-size:13px">${sync ? 'Your sign-in ended. Sign in again to keep backing up.' : 'Sign in to back up automatically and see the same log on every device.'}</span>
        <form id="signin" style="display:flex;flex-direction:column;gap:12px">
          <div class="field"><label class="lbl" for="sv-user">Login</label><input id="sv-user" class="input" value="${esc(sync?.user)}" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
          <div class="field"><label class="lbl" for="sv-pass">Password</label><input id="sv-pass" class="input" type="password" autocomplete="current-password" required></div>
          <span id="sv-err" role="alert" style="color:var(--orange);font-size:13px" hidden></span>
          <button class="btn primary" id="sv-go">Sign in</button>
        </form>`;
      el('#signin').addEventListener('submit', async (e) => {
        e.preventDefault();
        el('#sv-go').disabled = true; el('#sv-err').hidden = true;
        try {
          await signIn(db, el('#sv-user').value.trim(), el('#sv-pass').value);
        } catch (err) {
          if (!el('#signin')) return;
          el('#sv-err').textContent = err.message; el('#sv-err').hidden = false; el('#sv-go').disabled = false;
          return;
        }
        status.signedOut = false; status.error = '';
        await requestSync(db);
        if (location.hash === '#/settings') renderSettings({ ...ctx, settings: await getSettings(db) }); // show what the sync brought
      });
      return;
    }
    const when = sync.at ? new Date(sync.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Not yet';
    box.innerHTML = `
      <div class="kv"><span class="muted">Signed in as</span><b>${esc(sync.user)}</b></div>
      <div class="kv"><span class="muted">Last backup</span><b>${status.busy ? 'Backing up\u2026' : esc(when)}</b></div>
      <div class="kv"><span class="muted">Waiting to back up</span><b class="mono">${waiting}</b></div>
      ${status.error ? `<span role="status" style="color:var(--orange);font-size:13px">${esc(status.error)} It will try again by itself.</span>` : ''}
      <div class="grid2"><button type="button" class="btn" id="sv-now"${status.busy ? ' disabled' : ''}>Back up now</button><button type="button" class="btn" id="sv-out">Sign out</button></div>
      <span class="quiet" style="font-size:12px">Signing out leaves the log on this device. On a borrowed device, use Erase all data instead.</span>`;
    el('#sv-now').onclick = () => requestSync(db);
    el('#sv-out').onclick = async () => { await signOut(db); toast('Signed out. Backup is off on this device.'); renderSettings({ ...ctx, settings: await getSettings(db) }); };
  };
  await drawServer();
  // Redraws of this screen skip the router's cleanup, so each new listener replaces the last one.
  if (onSync) window.removeEventListener('qsolog-sync', onSync);
  onSync = drawServer;
  window.addEventListener('qsolog-sync', onSync);

  el('#export').addEventListener('click', async () => {
    const file = await exportBackup(db);
    const name = exportFilename(new Date(file.exportedAt));
    const blob = new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' });
    const asFile = typeof File !== 'undefined' ? new File([blob], name, { type: 'application/json' }) : null;
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    if (asFile && standalone && navigator.canShare?.({ files: [asFile] })) {
      try { await navigator.share({ files: [asFile], title: name }); } catch (err) { if (err?.name === 'AbortError') return; }
    } else {
      downloadBlob(blob, name);
    }
    toast(`Exported ${file.qsos.length} contacts.`);
    ctx.settings = settings = { ...settings, lastExportAt: file.exportedAt };
    renderSettings(ctx);
  });

  el('#import').addEventListener('click', () => el('#file').click());
  el('#file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    let obj;
    try { obj = JSON.parse(await file.text()); } catch { showError('That file isn\u2019t valid JSON.'); return; }
    pending = await previewImport(db, obj);
    if (!pending.ok) { showError(pending.error); pending = null; return; }
    const c = pending.counts;
    el('#preview').innerHTML = `
      <div class="preview inset">
        <span class="lbl" style="text-transform:none">Import preview · ${esc(file.name)}</span>
        <div class="grid4">
          <div><b style="color:var(--amber)">${c.new}</b><span>New</span></div>
          <div><b style="color:var(--blue-text)">${c.updated}</b><span>Updated</span></div>
          <div><b>${c.unchanged}</b><span>Same</span></div>
          <div><b class="quiet">${c.skipped}</b><span>Skipped</span></div>
        </div>
        <span class="quiet" style="font-size:12px">Nothing on this device is removed. Newer edits win.</span>
        <div class="grid2"><button type="button" class="btn" id="imp-cancel">Cancel</button><button type="button" class="btn primary" id="imp-ok"${pending.toWrite.length ? '' : ' disabled'}>Import ${pending.toWrite.length}</button></div>
      </div>`;
    el('#imp-cancel').onclick = () => { pending = null; el('#preview').innerHTML = ''; };
    el('#imp-ok').onclick = async () => {
      const n = pending.toWrite.length;
      await importBackup(db, pending);
      pending = null;
      toast(`Imported ${n} contact${n === 1 ? '' : 's'}.`);
      renderSettings(ctx);
    };
  });
  const showError = (msg) => { el('#preview').innerHTML = `<div class="preview inset" role="alert" style="color:var(--orange);font-size:14px">${esc(msg)} Nothing was imported.</div>`; };

  const dlg = el('#erase-dlg');
  el('#erase').addEventListener('click', async () => {
    const waiting = await pendingCount(db);
    el('#erase-note').textContent = !(await getSettings(db)).sync ? 'Export a backup first if you might want them.'
      : waiting ? `${waiting} of them are not on your server yet and would be lost.`
        : 'This device is also signed out. The copy on your server is kept.';
    el('#erase-word').value = ''; el('#erase-ok').disabled = true; dlg.showModal();
  });
  el('#erase-word').addEventListener('input', (e) => { el('#erase-ok').disabled = e.target.value.trim().toUpperCase() !== 'ERASE'; });
  dlg.addEventListener('close', async () => {
    if (dlg.returnValue !== 'ok') return;
    await signOut(db); // first, so a backup in progress can't refill the log
    await db.clear('qsos'); await db.clear('settings'); await db.clear('lookupCache');
    toast('All data erased.');
    ctx.go('#/');
  });
  return () => { window.removeEventListener('qsolog-sync', onSync); onSync = null; };
}
