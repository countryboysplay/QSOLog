![QSOLog](assets/banner.png)

# QSOLog

A local-first amateur radio logbook that runs in your phone's browser and installs to the home screen.

- Log contacts fast, online or off. Times show in your time zone or UTC (**Settings › Time**) and are always stored in UTC.
- Callsign lookup fills name, QTH, grid and location: [HamDB](https://hamdb.org/) first (US and some other countries), then [HamQTH](https://www.hamqth.com/) for the rest of the world.
- Worked-before badges from your own log.
- Contact map: your station, a pin per contact, great-circle lines, band and mode totals. Share it as a picture by text, email or any app; the picture shows your station where it is on the map.
- Guide for new operators, offline: Q codes, what to say, a callsign speller, US band limits by license class, signal reports and Morse shorthand.
- Works from the copy on the device, and backs up to your own server so every signed-in device shows the same log.
- On a computer (1,200 pixels wide or more) the map fills the window with the log form under it, and the logbook becomes a full table.
- You can also move a log by hand with **Settings › Export JSON** and **Import JSON** (imports merge; nothing is erased).

## Put it on GitHub Pages

1. Create a GitHub repository named `QSOLog` and push this folder to its `main` branch.
2. In the repository: **Settings › Pages › Build and deployment**, Source **Deploy from a branch**, Branch **main**, folder **/ (root)**, Save.
3. After a minute the app is at `https://<your-user>.github.io/QSOLog/`.
4. On iPhone, open that address in Safari, tap **Share › Add to Home Screen**. Use it from the home screen icon: Safari keeps an installed app's data, and it opens full screen.

## Look up calls outside the US

Without any setup, a call that HamDB doesn't have gets its country and a rough map position. For the name, QTH and grid:

1. Register free at [HamQTH](https://www.hamqth.com/).
2. There, open **Modify profile › Account & privacy › Apps and API keys** and make a key named QSOLog.
3. Paste it into **Settings › Callsign lookup › HamQTH API key**, once on each device. It is never synced or put in an export file.

## Back up

Open **Settings › Server backup** and sign in, once on each device. After that the app backs up after every contact, when you open it, and when you come back online. If the same contact was changed on two devices, the newest edit wins. The app page is public, but a device shows no contacts until someone signs in on it.

Signing out leaves the log on the device. On a borrowed device, use **Erase all data** instead; the copy on the server is kept.

The sync service, its login and how to deploy it are described in [server/README.md](server/README.md).

Without signing in, the log lives only in that browser. Export a backup from Settings now and then (the logbook reminds you after 7 days).

## Develop

No build step: the files in this folder are the app. To run locally, serve the folder (`python -m http.server`) and open `http://localhost:8000`.

Tests (Node 22 and Python 3.12): `npm install` then `npm test`.

When you change any app file, bump `VERSION` in `sw.js` (and `js/version.js`) so installed copies pick up the update; the app then shows a "Refresh" prompt.

Map data © OpenStreetMap contributors. Lookups by HamDB.org and HamQTH.com.
