# QSOLog sync service

A small Python service (standard library only) that keeps one copy of the log on the ZimaOS server. The app itself stays on GitHub Pages and talks to it at `https://qsolog.lindsayfam.org`.

| What | Where |
| --- | --- |
| Code on the server | `/opt/media-stack/compose/qsolog` (`server.py`, `compose.yaml`) |
| Log database | `/opt/media-stack/qsolog/qsolog.db`, inside the nightly 2:00 AM backup to the mini PC |
| Container | `qsolog`, on `127.0.0.1:8640` only |
| Public address | Cloudflare Tunnel `home-media`: `qsolog.lindsayfam.org` to `http://127.0.0.1:8640` |

## Set or change the login

Run this in a terminal and type the answers. It also signs out every device.

```
ssh -t zima docker exec -it qsolog python /app/server.py set-login
```

## Deploy a change

From the repo folder, in Git Bash:

```
tr -d '\r' < server/server.py | ssh zima 'cat > /opt/media-stack/compose/qsolog/server.py'
tr -d '\r' < server/compose.yaml | ssh zima 'cat > /opt/media-stack/compose/qsolog/compose.yaml'
ssh zima 'cd /opt/media-stack/compose/qsolog && DOCKER_CONFIG=/tmp/dockercfg docker compose up -d && docker restart qsolog'
```

## Restore an older log

Stop the container, copy `qsolog.db` from a snapshot on the mini PC (`/srv/zimaos-backup/snapshots/<date>/media-stack/qsolog/`), and start it. Devices notice the older copy, compare everything again and send back whatever is newer.

## How it works

- The newest edit of a contact wins (`updatedAt`). Deleted contacts stay in the database, marked deleted, so the delete reaches every device.
- Contacts travel in batches of 500 up and 1,000 down.
- The password is stored only as a scrypt hash, and device keys only as SHA-256 hashes. Ten login tries per address, and 100 overall, are allowed every 15 minutes.
- Browsers may only call it from `https://countryboysplay.github.io` (`QSOLOG_ORIGIN`).
