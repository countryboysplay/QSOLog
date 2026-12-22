# Ham Logbook PWA plan

Dec 18, 2026 · @Jonathan Lindsay

## Overview

A ham radio logbook PWA, hosted free on GitHub Pages, that keeps every contact on the device. Version 1.2 (22 Dec 2026) added automatic backup and sync to the ZimaOS server, behind a login; see [server/README.md](../../../server/README.md). Where this version 1 design says there is no server, account or sync, that no longer applies. It is modeled on [QSO Fieldbook](https://app.qsofieldbook.com/): local-first, no accounts, no server.

**Goals**

- Log a contact fast, on a phone or tablet, with or without signal.
- Fill in name, license class, grid and city from the callsign automatically when online.
- Own the data: one JSON file holds the whole log and restores on any device.

**Non-goals for now**

- Contest scoring, LoTW/QRZ upload, rig control.

**Anti-goals** (failure even if it works)

- An import that silently overwrites or loses contacts.
- A log that is lost when the browser clears storage with no warning.

**Decisions made**

| Decision | Choice | Decided by |
| --- | --- | --- |
| Hosting | GitHub Pages, static files | User |
| Storage | On-device only | User |
| Moving data | JSON export and import | User |
| Cloud backup | Not in this version | User |
| Callsign lookup | HamDB (free, no key, tested with KM4GZT), then HamQTH (version 1.4) | Claude’s call |
| Visual design | Separate visuals plan, before coding | User |

## Part 1: Backend dev plan

The “backend” is everything under the screens: on-device storage, the callsign lookup, import and export, and offline support. It all runs in the browser; nothing is hosted except the static files.

### Stack

- Plain HTML, CSS and JavaScript modules with no build step, so the repo deploys to GitHub Pages as-is.
- IndexedDB for storage, through a small in-house wrapper (one file, no dependency).
- A hand-written service worker and web manifest for install and offline use.
- Tests run in Node’s built-in test runner with `fake-indexeddb`, dev-only.

### Modules

| File | Job |
| --- | --- |
| `db.js` | Opens the database, runs version upgrades, wraps reads and writes |
| `qsos.js` | Create, edit, soft-delete, list, search and worked-before checks |
| `lookup.js` | HamDB and HamQTH requests, timeout, response parsing, cache |
| `backup.js` | Builds the export file; validates, previews and merges an import |
| `bands.js` | Frequency to band table (160 m through 70 cm) |
| `settings.js` | Station callsign, grid, defaults, lookup on/off |
| `sw.js` | Caches the app shell so it opens with no signal |

### Data model (IndexedDB database `hamlog`, version 1)

**Store `qsos`**, key `id`, indexes on `call`, `datetimeUtc` and `updatedAt`:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | UUID, made on create, never changes |
| `call` | string | Upper case, trimmed |
| `datetimeUtc` | ISO string | Defaults to now; ham logs use UTC |
| `freqMHz` | number | Optional |
| `band` | string | From `freqMHz`, or picked by hand |
| `mode` | string | FM, SSB, CW, FT8 and others |
| `rstSent`, `rstRcvd` | string | Default 59, or 599 for CW |
| `name`, `qth`, `state`, `grid`, `licenseClass` | string | Filled by lookup, editable |
| `myCall`, `myGrid` | string | Copied from settings at save time |
| `notes` | string | Free text |
| `createdAt`, `updatedAt` | ISO string | `updatedAt` changes on every edit |
| `deleted` | boolean | Soft delete, so imports and future sync can carry deletions |

**Map fields on each contact:** `lat`, `lon` (numbers) and `locSource` (`hamdb`, `hamqth`, `grid`, or `dxcc` for a rough position from the callsign’s prefix), so the map knows where to put the pin and how exact it is.

**Store `settings`**, one key-value record per setting.

**Store `lookupCache`**, key `call`: the parsed HamDB or HamQTH result and `fetchedAt`. Entries older than 30 days are refetched when online.

IDs, `updatedAt` and soft deletes are what the server sync (version 1.2) merges on.

### Callsign lookup

- Request `https://api.hamdb.org/v1/{CALL}/json/hamlog` first. All requests for one callsign share a 10-second timeout.
- Success is `hamdb.messages.status == "OK"`; anything else moves on to HamQTH.
- Offline or failed: use the cache if present, otherwise leave the fields blank. Logging never waits on lookup.
- HamQTH (version 1.4): `https://www.hamqth.com/api/v2/callbook/{CALL}` with the user’s API key, which stays on the device and out of exports. Skipped when no key is set.
- If neither knows the call: `/api/v2/dxcc?callsign={CALL}` (no key) gives the country and a rough position. This is not cached, so adding a key later fills in the rest.
- Calls with a slash skip HamDB. If the prefix is in another country than the home record (DL/W1AW), the country and position come from the prefix, and QTH and grid stay blank.

### Export

- One file, `hamlog-backup-YYYY-MM-DD.json`, saved through the browser download (or the share sheet on phones).
- Shape: `{ app: "hamlog", schemaVersion: 1, exportedAt, settings, qsos: [...] }`, deleted records included.
- After export, store `lastExportAt` for the backup reminder.

### Import

1. Read the chosen file and check `app` and `schemaVersion`; reject anything else with a plain message.
2. Check each record has an `id`, `call` and `datetimeUtc`; skip and count bad ones.
3. Show a preview: new, updated, unchanged and skipped counts.
4. On confirm, merge by `id`: a record is written only if it is new or its `updatedAt` is later. Nothing is ever erased by an import.

### Keeping data safe

- Ask the browser for persistent storage on first save (`navigator.storage.persist()`), so it is not cleared under storage pressure.
- Backup reminder on the logbook when the last export is over 7 days old and there are new contacts since.
- “Erase all data” lives only in Settings, behind a typed confirmation.

### Offline and install

- The service worker caches the app files on first visit; the app opens and logs with no network.
- A new version shows a “Refresh to update” notice instead of swapping files mid-use.
- The manifest sets name, icons, theme colour and standalone display for home-screen install.

### Contact map (`map.js`)

- [Leaflet](https://leafletjs.com/) map library, copied into the repo so it is cached for offline use; OpenStreetMap tiles, no API key.
- Pin location for each contact, best first: HamDB or HamQTH latitude and longitude, then the centre of the contact’s grid square, then the rough position for the callsign’s prefix, then none.
- My location: my grid from Settings, or the device’s GPS for portable and POTA operating.
- Great-circle lines from my location to every pin, computed in `map.js` (no extra library).
- Map tiles need signal; tiles already viewed are cached, and pins and lines always draw from local data.

### Build order

1. Repo, GitHub Pages, manifest and service worker shell
2. `db.js` and `qsos.js` with tests
3. `bands.js` and `settings.js`
4. `lookup.js` with cache, saving coordinates
5. `backup.js` export, then import with preview and merge, with tests
6. Persistent storage and backup reminder
7. Wire to the screens from the visuals plan
8. `map.js` and the map screen

## Part 2: App feature plan

Version 1 is four screens: Logbook, Log Contact, Map and Settings. Everything after that is ranked for later releases.

### Version 1

**Logbook (home)**

- Total contact count and the list, newest first: date/time, callsign, name/QTH, frequency, band, mode.
- Search by callsign; filter by date range.
- Tap a row to open it for editing.
- Backup reminder banner when an export is overdue.
- Big “Log contact” button.

**Log Contact (new and edit)**

- Callsign field; on leaving it (or tapping Look up), name, class, QTH, state and grid fill in from HamDB or HamQTH.
- Worked-before badge under the callsign: how many times and the last date, from the local log.
- Date/time defaults to now, shown in the device's time zone or UTC (Settings) and stored in UTC, with a tap to change it and a tap to snap back to now.
- Frequency, band (auto from frequency), mode, RST sent and received.
- Notes.
- “Save” and “Save & next” (keeps band and mode, clears the rest).
- Delete with a 5-second undo.

**Settings**

- Station: my callsign, my grid, default band and mode.
- Lookup on or off, and the HamQTH API key.
- Backup: Export JSON, Import JSON (with the preview and merge from Part 1), last export date.
- Storage: contact count, whether persistent storage was granted.
- Erase all data, with typed confirmation.
- App version and a Help page.

**Map**

- Like a POTA activation map: my location, a pin per contact, and great-circle lines out to each.
- Side panel: contact count, contacts per hour, bands, modes and countries worked.
- Filter by date range or one activation; tap a pin to see that contact.
- Share map (version 1.3) makes a picture to share or save, with my station at its real position.

**Guide** (version 1.5)

- Reference for new operators, with one search box: Q codes, a first contact script, a callsign speller, US band limits by class, signal reports, useful frequencies, common words and Morse shorthand.
- The content is in `js/guide.js`. Band limits come from FCC rules 97.301 to 97.313; check them again when the rules change.

**Throughout**

- Works offline and installs to the home screen.
- Phone-first layout that also works on a tablet and desktop.

### Version 1.1

- ADIF export, the standard file for uploading to LoTW and QRZ, plus CSV export.
- Stats: totals by band, mode and state; contacts per day.

### Later

- ADIF import from other loggers.
- Field Day and POTA logging modes.

## Part 3: Visual design plan

QSOLog uses a dark neumorphic look built on the supplied brand assets: soft raised and pressed-in surfaces on #2E2E2E, with amber marking the one main action on each screen.

### Colour tokens

| Token | Hex | Used for |
| --- | --- | --- |
| `--bg` | #2E2E2E | Page background and raised surfaces (primary) |
| `--inset` | #2A2A2A | Pressed-in surfaces: inputs, search, selected chips |
| `--shadow-dark` | #1D1D1D | Lower-right shadow of every neumorphic surface |
| `--shadow-light` | #3B3B3B | Upper-left highlight of every neumorphic surface |
| `--text` | #F2F2F2 | Main text, callsigns |
| `--text-2` | #BFC3C8 | Labels, secondary text |
| `--text-3` | #9AA0A6 | Times, hints, inactive nav |
| `--blue` | #4B6F9A | Band tags, map lines, bars, toggles (fills only; secondary) |
| `--blue-text` | #76A9D5 | Blue text: section titles, grids, auto values |
| `--orange` | #E67E22 | Worked-before badges, map pins, backup warning, erase button (tertiary) |
| `--amber` | #F2A900 | Main button, active nav item, selected state, focus ring (accent) |
| `--amber-hi` | #FFC04A | Inner highlight on amber buttons, hover |
| `--map-bg` | #1F242B | Map background under the tiles |
| `--ok` | #4CAF7A | Online dot, “Yes” status |

Contrast on #2E2E2E: #F2F2F2 is about 12:1, #BFC3C8 about 7.4:1, #F2A900 about 6.8:1 and #E67E22 about 4.8:1, all readable. #4B6F9A is about 2.6:1, so it never carries small text; #76A9D5 does instead.

### Neumorphic surfaces

| Surface | CSS |
| --- | --- |
| Raised (cards, buttons, nav) | `box-shadow: 7px 7px 16px #1D1D1D, -6px -6px 14px #3B3B3B` on #2E2E2E |
| Inset (inputs, selected chip) | `box-shadow: inset 4px 4px 9px #1C1C1C, inset -4px -4px 9px #383838` on #2A2A2A |
| Main button | #F2A900 fill, #2E2E2E text, raised shadow plus `inset 2px 2px 4px #FFC04A` |
| Focus | 2 px #F2A900 ring added to the surface’s own shadow |
| Warning card | Raised, plus a 1.5 px #E67E22 inner edge |

Shadows alone don’t show what’s tappable, so every focused or selected control also gets amber text or an amber ring.

### Type

- **Inter** (400, 500, 600, 700) for all interface text.
- **JetBrains Mono** (500, 700) for callsigns, frequencies, times, grids and numbers, so digits line up.
- Sizes: screen titles 22–26 px bold; callsign 28 px on entry and 19 px in the list; body 15–16 px; field labels 12 px semibold capitals; nothing under 11.5 px.
- Both fonts are bundled in the repo so the app looks the same offline.

### Shape and spacing

- Corner radius: 14 px inputs and small buttons, 18 px list cards, 22 px sections, 26 px bottom nav and summary panel.
- 20 px side padding; 12–20 px gaps between blocks.
- Every touch target at least 44 px; main buttons 56 px tall.

### Layout across devices

- Designed at iPhone 16 Pro Max size, 440 × 956.
- Widths are fluid down to 360 px; nothing is fixed to the 440 frame.
- `viewport-fit=cover` with `env(safe-area-inset-*)` padding keeps content clear of the Dynamic Island and home bar.
- Under 1200 px wide the content sits in a centred column up to 560 px wide.
- From 1200 px (version 1.3) the navigation is a header, the map is the home screen with totals, latest contacts and a two-row log form around it, the logbook is a table, and settings sit in two columns. It is the same markup, laid out by one block in `app.css`.

### Components

- **Bottom nav:** Logbook, a raised amber + button for Log Contact, Map, Settings; the current tab turns amber.
- **Contact row:** callsign in mono, city below, blue band tag and outlined mode tag, time; orange ×N badge when worked before.
- **Stat tiles:** large mono number with a small label; used on Logbook and Map.
- **Filter chips and segmented controls:** raised when off, pressed-in with amber text when on.
- **Toggle:** pressed-in track, amber knob when on, grey when off.
- **Map:** amber dot for my station with a soft glow, orange pins, blue great-circle lines, a raised popup for the tapped contact.

### Brand assets

| File | Where it goes |
| --- | --- |
| `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | Web manifest icons |
| `icon-192.png` | Apple touch icon (iPhone home screen) |
| `logo-horizontal.svg` | Logbook header |
| `icon.svg` | Favicon source |
| `splash.png` | iPhone launch screen |
| `banner.png` | GitHub README |

### Accessibility

- Real buttons, links and labelled inputs throughout; icon-only buttons carry labels.
- Text meets 4.5:1 contrast; colour is never the only signal (badges have text, selected chips change text colour too).
- Animations stop when the phone’s Reduce Motion setting is on.

## Open questions and next steps

- [x] App name: QSOLog.
- [x] GitHub repo name: QSOLog.
- [ ] Ham only, or also a GMRS log mode (GMRS calls are not in HamDB)?
- [ ] ADIF and CSV export: not built yet; are they wanted next?
- [x] Visual design plan: Part 3.
