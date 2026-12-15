"""SQLite-Datenbank. Jede Veranstaltung ist ein eigener Datenbereich (event_id).

Zugang nur über den Magic-Link (Token). Gespeichert wird der SHA-256-Hash.
Beim Nur-Lesen-Link zusätzlich der Klartext, damit er in den Einstellungen dauerhaft angezeigt werden kann.
Der Bearbeiten-Link wird nie im Klartext gespeichert.
Bestehende Datenbanken aus älteren Versionen werden beim Start automatisch übernommen.
"""
import datetime
import hashlib
import json
import os
import secrets
import sqlite3

DEFAULT_LISTS = ["Mitbringsel", "Wünsche", "Spiele"]

SCHEMA = """
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    date_from TEXT NOT NULL DEFAULT '',
    date_to TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_access TEXT NOT NULL DEFAULT (date('now')),
    contact_email TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS access_tokens (
    id INTEGER PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('write','read')),
    token_hash TEXT NOT NULL UNIQUE,
    token_plain TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    revoked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS participants (
    id INTEGER PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    group_name TEXT NOT NULL DEFAULT '',
    UNIQUE (event_id, name)
);
CREATE TABLE IF NOT EXISTS cost_categories (
    id INTEGER PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    participant_ids TEXT NOT NULL DEFAULT '[]',
    presence_mode TEXT NOT NULL DEFAULT 'none',
    UNIQUE (event_id, name)
);
CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    category_id INTEGER NOT NULL REFERENCES cost_categories(id) ON DELETE CASCADE,
    payer_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    description TEXT NOT NULL DEFAULT '',
    amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
    incurred_on TEXT NOT NULL DEFAULT (date('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS meals (
    id INTEGER PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    slot TEXT NOT NULL CHECK (slot IN ('morgens','mittags','abends','kuchen')),
    description TEXT NOT NULL DEFAULT '',
    link TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    cook_id INTEGER REFERENCES participants(id) ON DELETE SET NULL,
    cook_group TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS shopping_items (
    id INTEGER PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    checked INTEGER NOT NULL DEFAULT 0,
    meal_id INTEGER REFERENCES meals(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS wish_lists (
    id INTEGER PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    UNIQUE (event_id, name)
);
CREATE TABLE IF NOT EXISTS wishes (
    id INTEGER PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    list_id INTEGER NOT NULL REFERENCES wish_lists(id) ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'bring' CHECK (kind IN ('bring','wish')),
    text TEXT NOT NULL,
    participant_id INTEGER REFERENCES participants(id) ON DELETE SET NULL,
    group_name TEXT NOT NULL DEFAULT '',
    done INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS presence (
    id INTEGER PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    UNIQUE (participant_id, day)
);
"""


def _table_exists(conn, name):
    return conn.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", (name,)).fetchone() is not None


def _columns(conn, name):
    return {r["name"] for r in conn.execute(f"PRAGMA table_info({name})")}


def connect(path=None):
    path = path or os.environ.get("DB_PATH", "/data/app.db")
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    # Alte Tabellen, die umgebaut werden müssen, zuerst umbenennen
    old = set()
    if _table_exists(conn, "presence") and "day" not in _columns(conn, "presence"):
        conn.execute("ALTER TABLE presence RENAME TO presence_old")
        old.add("presence")
    if _table_exists(conn, "wishes") and "list_id" not in _columns(conn, "wishes"):
        conn.execute("ALTER TABLE wishes RENAME TO wishes_old")
        old.add("wishes")
    conn.commit()
    conn.executescript(SCHEMA)
    _additive(conn)  # Spalten nachrüsten und Standardlisten sicherstellen (vor der Wunsch-Migration)
    if "presence" in old:
        _migrate_presence(conn)
    if "wishes" in old:
        _migrate_wishes(conn)
    _derive_wish_kinds(conn)
    return conn


def _derive_wish_kinds(conn):
    """Die Art ergibt sich aus Person oder Gruppe: mit Zuweisung = Packliste, ohne = Wunsch.
    Alte Angaben „Von wem?“ bei Wünschen entfallen. Mehrfach ausführbar."""
    conn.execute("UPDATE wishes SET participant_id = NULL, group_name = '' WHERE kind = 'wish'")
    conn.execute("UPDATE wishes SET kind = CASE WHEN participant_id IS NULL AND group_name = '' THEN 'wish' ELSE 'bring' END, "
                 "done = CASE WHEN participant_id IS NULL AND group_name = '' THEN 0 ELSE done END")
    conn.commit()


def _migrate_presence(conn):
    """Anwesenheitszeiträume (von/bis) werden zu einzelnen Tagen."""
    for r in conn.execute("SELECT event_id, participant_id, date_from, date_to FROM presence_old").fetchall():
        d = datetime.date.fromisoformat(r["date_from"])
        end = datetime.date.fromisoformat(r["date_to"])
        while d <= end:
            conn.execute("INSERT OR IGNORE INTO presence (event_id, participant_id, day) VALUES (?, ?, ?)",
                         (r["event_id"], r["participant_id"], d.isoformat()))
            d += datetime.timedelta(days=1)
    conn.execute("DROP TABLE presence_old")
    conn.commit()


def _migrate_wishes(conn):
    """Alte Arten (Packliste, Mitbringsel, Wunsch, Spiel) werden zu den Listen."""
    mapping = {"Wunsch": "Wünsche", "Mitbringsel": "Mitbringsel", "Packliste": "Mitbringsel", "Spiel": "Spiele"}
    for r in conn.execute("SELECT event_id, kind, text, participant_id, done FROM wishes_old").fetchall():
        lst = conn.execute("SELECT id FROM wish_lists WHERE event_id = ? AND name = ?",
                           (r["event_id"], mapping.get(r["kind"], "Wünsche"))).fetchone()
        wish_kind = "wish" if r["kind"] == "Wunsch" else "bring"
        conn.execute("INSERT INTO wishes (event_id, list_id, kind, text, participant_id, done) VALUES (?, ?, ?, ?, ?, ?)",
                     (r["event_id"], lst["id"], wish_kind, r["text"], r["participant_id"], r["done"]))
    conn.execute("DROP TABLE wishes_old")
    conn.commit()


def _additive(conn):
    """Spalten nachrüsten, die in älteren Versionen fehlen. Danach Standardlisten für alle Veranstaltungen."""
    if "presence_mode" not in _columns(conn, "cost_categories"):
        conn.execute("ALTER TABLE cost_categories ADD COLUMN presence_mode TEXT NOT NULL DEFAULT 'none'")
    if "meal_id" not in _columns(conn, "shopping_items"):
        conn.execute("ALTER TABLE shopping_items ADD COLUMN meal_id INTEGER REFERENCES meals(id) ON DELETE CASCADE")
    if "cook_group" not in _columns(conn, "meals"):
        conn.execute("ALTER TABLE meals ADD COLUMN cook_group TEXT NOT NULL DEFAULT ''")
    if "details" not in _columns(conn, "meals"):
        conn.execute("ALTER TABLE meals ADD COLUMN details TEXT NOT NULL DEFAULT ''")
    if "group_name" not in _columns(conn, "wishes"):
        conn.execute("ALTER TABLE wishes ADD COLUMN group_name TEXT NOT NULL DEFAULT ''")
    if "last_access" not in _columns(conn, "events"):
        conn.execute("ALTER TABLE events ADD COLUMN last_access TEXT NOT NULL DEFAULT ''")
        conn.execute("UPDATE events SET last_access = date('now')")  # bestehende Veranstaltungen starten mit heute
    if "contact_email" not in _columns(conn, "events"):
        conn.execute("ALTER TABLE events ADD COLUMN contact_email TEXT NOT NULL DEFAULT ''")
    if "token_plain" not in _columns(conn, "access_tokens"):
        conn.execute("ALTER TABLE access_tokens ADD COLUMN token_plain TEXT NOT NULL DEFAULT ''")
    if "kind" not in _columns(conn, "wishes"):
        conn.execute("ALTER TABLE wishes ADD COLUMN kind TEXT NOT NULL DEFAULT 'bring'")
    conn.execute("UPDATE cost_categories SET presence_mode = 'none' WHERE presence_mode = 'expense_day'")
    for r in conn.execute("SELECT id FROM events").fetchall():
        add_default_lists(conn, r["id"])
    conn.commit()


def add_default_lists(conn, eid):
    for pos, name in enumerate(DEFAULT_LISTS):
        conn.execute("INSERT OR IGNORE INTO wish_lists (event_id, name, position) VALUES (?, ?, ?)", (eid, name, pos))


def hash_token(token):
    return hashlib.sha256(token.encode()).hexdigest()


def new_token(conn, event_id, role):
    """Erzeugt einen Zugangs-Token. Der Bearbeiten-Token wird nur an die Mail übergeben.
    Der Nur-Lesen-Token wird zusätzlich im Klartext gespeichert, damit er dauerhaft angezeigt werden kann."""
    token = secrets.token_urlsafe(24)
    plain = token if role == "read" else ""
    conn.execute("INSERT INTO access_tokens (event_id, role, token_hash, token_plain) VALUES (?, ?, ?, ?)",
                 (event_id, role, hash_token(token), plain))
    conn.commit()
    return token


def resolve(conn, token):
    """Gibt {'event_id', 'role', 'name'} für einen gültigen Token zurück, sonst None."""
    if not token:
        return None
    row = conn.execute(
        "SELECT t.event_id, t.role, e.name FROM access_tokens t JOIN events e ON e.id = t.event_id "
        "WHERE t.token_hash = ? AND t.revoked = 0", (hash_token(token),)).fetchone()
    return dict(row) if row else None


def touch_event(conn, eid, today=None):
    """Merkt den Tag des letzten Aufrufs. Höchstens ein Schreibzugriff pro Tag und Veranstaltung."""
    day = (today or datetime.date.today()).isoformat()
    cur = conn.execute("UPDATE events SET last_access = ? WHERE id = ? AND last_access < ?", (day, eid, day))
    if cur.rowcount:
        conn.commit()


def read_link_token(conn, eid):
    """Klartext des aktiven Nur-Lesen-Tokens oder None (z. B. bei Links aus älteren Versionen)."""
    row = conn.execute(
        "SELECT token_plain FROM access_tokens WHERE event_id = ? AND role = 'read' AND revoked = 0 "
        "AND token_plain != '' ORDER BY id DESC LIMIT 1", (eid,)).fetchone()
    return row["token_plain"] if row else None


def revoke_read_tokens(conn, eid):
    conn.execute("UPDATE access_tokens SET revoked = 1, token_plain = '' WHERE event_id = ? AND role = 'read' AND revoked = 0", (eid,))


def create_event(conn, name, date_from="", date_to=""):
    cur = conn.execute("INSERT INTO events (name, date_from, date_to) VALUES (?, ?, ?)", (name, date_from, date_to))
    add_default_lists(conn, cur.lastrowid)
    conn.commit()
    return cur.lastrowid


def copy_structure(conn, src, dst):
    """Kopiert Teilnehmer, Kostenkategorien und Listen. Alles andere bleibt leer."""
    pmap = {}
    for p in conn.execute("SELECT id, name, group_name FROM participants WHERE event_id = ? ORDER BY id", (src,)).fetchall():
        cur = conn.execute("INSERT INTO participants (event_id, name, group_name) VALUES (?, ?, ?)",
                           (dst, p["name"], p["group_name"]))
        pmap[p["id"]] = cur.lastrowid
    for c in conn.execute("SELECT * FROM cost_categories WHERE event_id = ?", (src,)).fetchall():
        parts = [pmap[x] for x in json.loads(c["participant_ids"]) if x in pmap]
        conn.execute("INSERT INTO cost_categories (event_id, name, participant_ids, presence_mode) VALUES (?, ?, ?, ?)",
                     (dst, c["name"], json.dumps(sorted(parts)), c["presence_mode"]))
    conn.execute("DELETE FROM wish_lists WHERE event_id = ?", (dst,))
    for l in conn.execute("SELECT name, position FROM wish_lists WHERE event_id = ? ORDER BY position", (src,)).fetchall():
        conn.execute("INSERT INTO wish_lists (event_id, name, position) VALUES (?, ?, ?)", (dst, l["name"], l["position"]))
    conn.commit()
