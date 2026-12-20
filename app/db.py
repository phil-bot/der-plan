"""SQLite-Datenbank. Jede Veranstaltung ist ein eigener Datenbereich (event_id).

Zugang nur über den Magic-Link (Token). Gespeichert wird der SHA-256-Hash.
Beim Nur-Lesen-Link zusätzlich der Klartext, damit er in den Einstellungen dauerhaft angezeigt werden kann.
Der Bearbeiten-Link wird nie im Klartext gespeichert.
"""
import datetime
import hashlib
import json
import os
import re
import secrets
import sqlite3

from app import supermarkt

DEFAULT_LISTS = ["Mitbringsel", "Spiele"]  # nur für neue Veranstaltungen
# Uhrzeiten der Mahlzeiten: Wer vorher abreist oder später ankommt, isst nicht mit
MEAL_ORDER = ("morgens", "mittags", "kuchen", "abends")
DEFAULT_MEAL_TIMES = {"morgens": "08:00", "mittags": "12:30", "kuchen": "15:30", "abends": "18:30"}
TIME_RE = re.compile(r"([01]\d|2[0-3]):[0-5]\d")

SCHEMA = """
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    date_from TEXT NOT NULL DEFAULT '',
    date_to TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_access TEXT NOT NULL DEFAULT (date('now')),
    contact_email TEXT NOT NULL DEFAULT '',
    meal_times TEXT NOT NULL DEFAULT ''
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
    factor REAL NOT NULL DEFAULT 1,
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
CREATE TABLE IF NOT EXISTS recipes (
    id INTEGER PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    persons REAL NOT NULL CHECK (persons > 0),
    link TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    UNIQUE (event_id, name)
);
CREATE TABLE IF NOT EXISTS recipe_items (
    id INTEGER PRIMARY KEY,
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    amount REAL,
    unit TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS shopping_checks (
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    amount REAL NOT NULL,
    PRIMARY KEY (event_id, key)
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
    cook_group TEXT NOT NULL DEFAULT '',
    recipe_id INTEGER REFERENCES recipes(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS shopping_items (
    id INTEGER PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    amount REAL,
    unit TEXT NOT NULL DEFAULT '',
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
CREATE TABLE IF NOT EXISTS rooms (id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE, name TEXT NOT NULL, beds INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS room_members (id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE, room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE, persons INTEGER NOT NULL, UNIQUE (room_id, participant_id));
CREATE TABLE IF NOT EXISTS rides (id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE, driver_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    direction TEXT NOT NULL, origin TEXT NOT NULL DEFAULT '', time TEXT NOT NULL DEFAULT '', seats INTEGER NOT NULL,
    amount_cents INTEGER NOT NULL DEFAULT 0, split TEXT NOT NULL DEFAULT 'riders');
CREATE TABLE IF NOT EXISTS ride_members (id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE, ride_id INTEGER NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
    participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE, persons INTEGER NOT NULL, UNIQUE (ride_id, participant_id));
"""


def connect(path=None):
    path = path or os.environ.get("DB_PATH", "/data/app.db")
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.executescript(SCHEMA)
    add_missing_columns(conn)
    return conn


def add_missing_columns(conn):
    """Ergänzt neue Spalten in bestehenden Datenbanken."""
    had_amount = "amount" in [r[1] for r in conn.execute("PRAGMA table_info(shopping_items)")]
    for table, column, ddl in (
            ("recipe_items", "note", "TEXT NOT NULL DEFAULT ''"),
            ("shopping_items", "amount", "REAL"),
            ("shopping_items", "unit", "TEXT NOT NULL DEFAULT ''"),
            ("events", "meal_times", "TEXT NOT NULL DEFAULT ''"),
            ("participants", "factor", "REAL NOT NULL DEFAULT 1"),
            ("presence", "time_from", "TEXT NOT NULL DEFAULT ''"),
            ("presence", "time_to", "TEXT NOT NULL DEFAULT ''"),
            ("meals", "recipe_id", "INTEGER REFERENCES recipes(id) ON DELETE SET NULL")):
        if column not in [r[1] for r in conn.execute(f"PRAGMA table_info({table})")]:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")
    # Links an Gerichten entfallen: sie wandern in die Notizen
    conn.execute("UPDATE meals SET details = TRIM(details || char(10) || link, char(10)), link = '' WHERE link != ''")
    if not had_amount:
        migrate_shopping_notes(conn)
    conn.commit()


NOTE_QUANTITY = re.compile(r"\s*(\d+(?:[.,]\d+)?)\s*([^\d\s,;]+)?\s*")


def migrate_shopping_notes(conn):
    """Einmalig beim Anlegen der Spalten Menge und Einheit: Notizen wie „500 g“ oder „6“ werden zu Menge und
    Einheit, wenn der Artikel im Katalog steht und die Einheit dazu passt. Alles andere bleibt als Notiz stehen."""
    try:
        for r in conn.execute("SELECT id, name, note FROM shopping_items WHERE note != ''").fetchall():
            m = NOTE_QUANTITY.fullmatch(r["note"])
            product = supermarkt.find(r["name"])
            if not m or not product:
                continue
            allowed = supermarkt.allowed_units(product)
            unit = supermarkt.unit_label(m.group(2) or "")
            if unit == "" and "Stück" in allowed:
                unit = "Stück"
            if unit in allowed:
                conn.execute("UPDATE shopping_items SET amount = ?, unit = ?, note = '' WHERE id = ?",
                             (float(m.group(1).replace(",", ".")), unit, r["id"]))
    except (OSError, ValueError):  # Katalog nicht lesbar: Notizen bleiben, wie sie sind
        pass


def clean_meal_times(value):
    """Prüft die Uhrzeiten der Mahlzeiten und gibt {Mahlzeit: 'HH:MM'} zurück (ValueError bei Fehlern)."""
    if not isinstance(value, dict):
        raise ValueError("Die Zeiten der Mahlzeiten haben ein unerwartetes Format")
    times = {}
    for slot in MEAL_ORDER:
        t = str(value.get(slot) or "").strip()
        if not TIME_RE.fullmatch(t):
            raise ValueError("Bitte alle Uhrzeiten der Mahlzeiten als HH:MM angeben")
        times[slot] = t
    ordered = [times[slot] for slot in MEAL_ORDER]
    if any(a >= b for a, b in zip(ordered, ordered[1:])):
        raise ValueError("Die Mahlzeiten müssen zeitlich aufeinander folgen: Morgens, Mittags, Kuchen, Abends")
    return times


def meal_times_column(times):
    """Wert für die Spalte: leer bedeutet Standardzeiten."""
    return "" if times == DEFAULT_MEAL_TIMES else json.dumps(times)


def get_meal_times(conn, eid):
    """Uhrzeiten der Mahlzeiten dieser Veranstaltung (Standard, solange nichts eigenes gespeichert ist)."""
    row = conn.execute("SELECT meal_times FROM events WHERE id = ?", (eid,)).fetchone()
    try:
        return clean_meal_times(json.loads(row["meal_times"])) if row and row["meal_times"] else dict(DEFAULT_MEAL_TIMES)
    except ValueError:
        return dict(DEFAULT_MEAL_TIMES)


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
    conn.commit()  # auch ohne Treffer: sonst bleibt die Schreibsperre bestehen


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
    """Kopiert Teilnehmer, Kostenkategorien, Rezepte, Listen und Mahlzeiten-Zeiten. Alles andere bleibt leer."""
    conn.execute("UPDATE events SET meal_times = (SELECT meal_times FROM events WHERE id = ?) WHERE id = ?", (src, dst))
    pmap = {}
    for p in conn.execute("SELECT id, name, group_name, factor FROM participants WHERE event_id = ? ORDER BY id", (src,)).fetchall():
        cur = conn.execute("INSERT INTO participants (event_id, name, group_name, factor) VALUES (?, ?, ?, ?)",
                           (dst, p["name"], p["group_name"], p["factor"]))
        pmap[p["id"]] = cur.lastrowid
    for c in conn.execute("SELECT * FROM cost_categories WHERE event_id = ?", (src,)).fetchall():
        parts = [pmap[x] for x in json.loads(c["participant_ids"]) if x in pmap]
        conn.execute("INSERT INTO cost_categories (event_id, name, participant_ids, presence_mode) VALUES (?, ?, ?, ?)",
                     (dst, c["name"], json.dumps(sorted(parts)), c["presence_mode"]))
    for r in conn.execute("SELECT * FROM recipes WHERE event_id = ?", (src,)).fetchall():
        rid = conn.execute("INSERT INTO recipes (event_id, name, persons, link, details) VALUES (?, ?, ?, ?, ?)",
                           (dst, r["name"], r["persons"], r["link"], r["details"])).lastrowid
        conn.execute("INSERT INTO recipe_items (recipe_id, amount, unit, name, note) "
                     "SELECT ?, amount, unit, name, note FROM recipe_items WHERE recipe_id = ? ORDER BY id", (rid, r["id"]))
    conn.execute("DELETE FROM wish_lists WHERE event_id = ?", (dst,))
    for l in conn.execute("SELECT name, position FROM wish_lists WHERE event_id = ? ORDER BY position", (src,)).fetchall():
        conn.execute("INSERT INTO wish_lists (event_id, name, position) VALUES (?, ?, ?)", (dst, l["name"], l["position"]))
    conn.commit()
