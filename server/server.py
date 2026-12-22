"""QSOLog sync service: one login, one log, standard library only. See server/README.md."""
import base64, getpass, hashlib, hmac, json, os, secrets, sqlite3, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DB_PATH = os.environ.get('QSOLOG_DB', '/data/qsolog.db')
ORIGIN = os.environ.get('QSOLOG_ORIGIN', 'https://countryboysplay.github.io')
PAGE = 1000                  # records per response
MAX_PUSH = 500               # records per request
MAX_BODY = 20 * 1024 * 1024
WINDOW, PER_IP, OVERALL = 15 * 60, 10, 100  # login attempts allowed per 15 minutes

lock = threading.Lock()      # one database connection, one request at a time
login_lock = threading.Lock()
attempts = []                # (time, client)


class Bad(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def connect(path):
    db = sqlite3.connect(path, check_same_thread=False, timeout=30)
    db.executescript('''
        CREATE TABLE IF NOT EXISTS qsos (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, updated TEXT NOT NULL, body TEXT NOT NULL);
        CREATE UNIQUE INDEX IF NOT EXISTS qsos_rev ON qsos (rev);
        CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS tokens (hash TEXT PRIMARY KEY, created INTEGER NOT NULL);
    ''')
    with db:
        db.execute("INSERT OR IGNORE INTO meta VALUES ('epoch', ?)", (secrets.token_hex(8),))
    return db


def meta(db, key):
    row = db.execute('SELECT value FROM meta WHERE key = ?', (key,)).fetchone()
    return row[0] if row else None


def set_meta(db, key, value):
    db.execute('INSERT OR REPLACE INTO meta VALUES (?, ?)', (key, value))


def scrypt(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 * 1024 * 1024)


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def set_login(db, user, password):
    salt = secrets.token_bytes(16)
    with db:
        set_meta(db, 'login', json.dumps({
            'user': user, 'salt': base64.b64encode(salt).decode(), 'hash': base64.b64encode(scrypt(password, salt)).decode()}))
        db.execute('DELETE FROM tokens')  # a new password signs out every device


def login(db, body, client):
    user, password = body.get('user'), body.get('password')
    if not isinstance(user, str) or not isinstance(password, str):
        raise Bad(400, 'Enter your login and password.')
    with login_lock:
        now = time.monotonic()
        attempts[:] = [a for a in attempts if a[0] > now - WINDOW]
        if len(attempts) >= OVERALL or sum(a[1] == client for a in attempts) >= PER_IP:
            raise Bad(429, 'Too many tries. Wait 15 minutes and try again.')
        attempts.append((now, client))
        with lock:
            saved = meta(db, 'login')
        if not saved:
            raise Bad(503, 'The server has no login set yet.')
        saved = json.loads(saved)
        good = hmac.compare_digest(scrypt(password, base64.b64decode(saved['salt'])), base64.b64decode(saved['hash']))
        if not (hmac.compare_digest(user.strip().lower().encode(), saved['user'].lower().encode()) and good):
            raise Bad(401, 'Wrong login or password.')
        attempts[:] = [a for a in attempts if a[1] != client]
    token = secrets.token_urlsafe(32)
    with lock, db:
        db.execute('INSERT INTO tokens VALUES (?, ?)', (token_hash(token), int(time.time())))
    return {'token': token}


def text(v):
    return isinstance(v, str) and v != ''


def sync(db, body):
    """Store the newer version of each pushed contact, then return what changed after `since`."""
    pushed, since, call = body.get('qsos', []), body.get('since', 0), body.get('myCall')
    if not isinstance(pushed, list) or len(pushed) > MAX_PUSH or type(since) is not int or since < 0:
        raise Bad(400, 'Bad sync request.')
    if not all(isinstance(q, dict) and text(q.get('id')) and text(q.get('call')) and text(q.get('datetimeUtc'))
               and isinstance(q.get('updatedAt', ''), str) for q in pushed):
        raise Bad(400, 'Bad contact in sync request.')
    if call is not None and not (isinstance(call, dict) and text(call.get('at')) and isinstance(call.get('value'), str)):
        raise Bad(400, 'Bad callsign in sync request.')

    with lock, db:
        top = db.execute('SELECT COALESCE(MAX(rev), 0) FROM qsos').fetchone()[0]
        epoch = meta(db, 'epoch')
        if body.get('epoch') not in (None, epoch):
            return {'reset': True}
        if since > top:  # this database was restored from an older copy: make every device compare in full
            set_meta(db, 'epoch', secrets.token_hex(8))
            return {'reset': True}

        for q in pushed:
            updated = q.get('updatedAt', '')
            cur = db.execute('SELECT updated FROM qsos WHERE id = ?', (q['id'],)).fetchone()
            if cur is None or updated > cur[0]:
                top += 1
                db.execute('INSERT OR REPLACE INTO qsos VALUES (?, ?, ?, ?)', (q['id'], top, updated, json.dumps(q)))

        stored = json.loads(meta(db, 'myCall') or 'null')
        if call and (not stored or call['at'] > stored['at']):
            stored = {'value': call['value'], 'at': call['at']}
            set_meta(db, 'myCall', json.dumps(stored))

        rows = db.execute('SELECT id, rev, body FROM qsos WHERE rev > ? ORDER BY rev LIMIT ?', (since, PAGE + 1)).fetchall()
        more = len(rows) > PAGE
        rows = rows[:PAGE]
        out = {r[0]: r[2] for r in rows}
        # Always answer with the stored version of what was pushed, so the device knows where it stands.
        for q in pushed:
            if q['id'] not in out:
                out[q['id']] = db.execute('SELECT body FROM qsos WHERE id = ?', (q['id'],)).fetchone()[0]
        return {'epoch': epoch, 'rev': rows[-1][1] if rows else since, 'more': more,
                'qsos': [json.loads(b) for b in out.values()], 'myCall': stored}


class Handler(BaseHTTPRequestHandler):
    timeout = 30
    server_version, sys_version = 'qsolog', ''

    def reply(self, status, obj=None):
        data = b'' if obj is None else json.dumps(obj).encode()
        self.send_response(status)
        self.send_header('Access-Control-Allow-Origin', ORIGIN)
        self.send_header('Access-Control-Allow-Headers', 'authorization, content-type')
        self.send_header('Access-Control-Max-Age', '86400')
        self.send_header('Vary', 'Origin')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def body(self, limit):
        try:
            size = int(self.headers.get('Content-Length', ''))
        except ValueError:
            raise Bad(411, 'Missing length.')
        if not 0 <= size <= limit:
            raise Bad(413, 'Request too large.')
        try:
            obj = json.loads(self.rfile.read(size) or b'{}')
        except (ValueError, RecursionError):
            raise Bad(400, 'Not valid JSON.')
        if not isinstance(obj, dict):
            raise Bad(400, 'Not a JSON object.')
        return obj

    def discard(self):
        # Closing with unread data can drop the reply, and the device would never see the 401.
        left = min(int(self.headers.get('Content-Length') or 0), MAX_BODY)
        while left > 0 and (chunk := self.rfile.read(min(left, 65536))):
            left -= len(chunk)

    def do_OPTIONS(self):
        self.reply(204)

    def do_GET(self):
        self.reply(200 if self.path == '/health' else 404, {'ok': self.path == '/health'})

    def do_POST(self):
        db = self.server.db
        try:
            if self.path == '/login':
                # Only cloudflared can reach this port, so its client address header can be trusted.
                client = self.headers.get('CF-Connecting-IP') or self.client_address[0]
                return self.reply(200, login(db, self.body(4096), client))
            if self.path not in ('/sync', '/logout'):
                raise Bad(404, 'Not found.')
            token = token_hash(self.headers.get('Authorization', '').removeprefix('Bearer '))
            with lock:
                known = db.execute('SELECT 1 FROM tokens WHERE hash = ?', (token,)).fetchone()
            if not known:
                self.discard()
                raise Bad(401, 'Sign in again.')
            if self.path == '/logout':
                with lock, db:
                    db.execute('DELETE FROM tokens WHERE hash = ?', (token,))
                return self.reply(200, {})
            self.reply(200, sync(db, self.body(MAX_BODY)))
        except Bad as e:
            self.reply(e.status, {'error': str(e)})
        except (ConnectionError, TimeoutError):
            self.close_connection = True
        except Exception as e:
            print('error:', type(e).__name__, e, file=sys.stderr, flush=True)
            self.reply(500, {'error': 'The server had a problem.'})


def make_server(path, host, port):
    server = ThreadingHTTPServer((host, port), Handler)
    server.db = connect(path)
    return server


if __name__ == '__main__':
    if sys.argv[1:] == ['set-login']:
        user = input('Login name: ').strip()
        password = getpass.getpass('Password (12 or more characters): ')
        if not user or len(password) < 12:
            sys.exit('Nothing changed: a login name and a password of 12 or more characters are needed.')
        if getpass.getpass('Same password again: ') != password:
            sys.exit('Nothing changed: the passwords do not match.')
        set_login(connect(DB_PATH), user, password)
        print('Login saved. Every device has to sign in with it now.')
    else:
        make_server(DB_PATH, '0.0.0.0', 8000).serve_forever()
