"""Export und Import einer Veranstaltung als JSON.

Die Datei enthält bewusst KEINE Zugangslinks und KEINE E-Mail-Adresse.
Beziehungen werden über Namen angegeben (Teilnehmer, Kategorien, Listen). Namen müssen
daher innerhalb einer Veranstaltung eindeutig sein, was die App beim Anlegen ohnehin erzwingt.
"""
import datetime
import json
import re
import sqlite3

from app.costs import participants_json, valid_factor, FACTOR_ERROR, MAX_AMOUNT_CENTS
from app.db import clean_meal_times, get_meal_times, meal_times_column
from app.recipes import recipes_list

FORMAT = "der-plan-export"
VERSION = 7
MAX_ITEMS = 5000
MEAL_SLOTS = ("morgens", "mittags", "abends", "kuchen")
PRESENCE_MODES = ("none", "presence_days")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class TransferError(Exception):
    """Fehler mit einer Meldung für die Nutzerin bzw. den Nutzer (auf Deutsch)."""


# ---------- Export ----------
def _members(conn, table, key, item, pname):
    return [{"participant": pname.get(r["participant_id"]), "persons": r["persons"]}
            for r in conn.execute(f"SELECT participant_id, persons FROM {table} WHERE {key} = ?", (item,))]


def export_event(conn, eid):
    ev = conn.execute("SELECT name, date_from, date_to FROM events WHERE id = ?", (eid,)).fetchone()

    def in_range(day):
        # Einträge außerhalb des Zeitraums entfallen, sonst ließe sich die Datei nicht wieder importieren
        return bool(ev["date_from"]) and ev["date_from"] <= day <= ev["date_to"]

    parts = conn.execute("SELECT id, name, group_name, factor FROM participants WHERE event_id = ? ORDER BY id", (eid,)).fetchall()
    pname = {r["id"]: r["name"] for r in parts}

    cats = conn.execute("SELECT id, name, participant_ids, presence_mode FROM cost_categories WHERE event_id = ? ORDER BY id",
                        (eid,)).fetchall()
    cname = {c["id"]: c["name"] for c in cats}
    expenses = conn.execute("SELECT category_id, payer_id, description, amount_cents, incurred_on FROM expenses "
                            "WHERE event_id = ? ORDER BY incurred_on, id", (eid,)).fetchall()

    meals = conn.execute("SELECT id, day, slot, description, details, link, cook_id, cook_group, recipe_id FROM meals WHERE event_id = ? "
                         "ORDER BY day, id", (eid,)).fetchall()
    meal_items = {}
    for it in conn.execute("SELECT name, amount, unit, note, checked, meal_id FROM shopping_items WHERE event_id = ? "
                           "AND meal_id IS NOT NULL ORDER BY id", (eid,)):
        meal_items.setdefault(it["meal_id"], []).append({"name": it["name"], "amount": it["amount"], "unit": it["unit"], "note": it["note"],
                                                       "checked": bool(it["checked"])})

    lists = conn.execute("SELECT id, name FROM wish_lists WHERE event_id = ? ORDER BY position, id", (eid,)).fetchall()
    lname = {l["id"]: l["name"] for l in lists}

    recipes = recipes_list(conn, eid)
    rname = {r["id"]: r["name"] for r in recipes}

    return {
        "format": FORMAT,
        "version": VERSION,
        "exported_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "event": {"name": ev["name"], "date_from": ev["date_from"], "date_to": ev["date_to"],
                  "meal_times": get_meal_times(conn, eid)},
        "participants": [{"name": p["name"], "group": p["group_name"], "factor": p["factor"]} for p in parts],
        "categories": [{
            "name": c["name"],
            "presence_mode": c["presence_mode"],
            "participants": sorted(pname[x] for x in json.loads(c["participant_ids"]) if x in pname),
        } for c in cats],
        "expenses": [{
            "category": cname.get(e["category_id"]),
            "payer": pname.get(e["payer_id"]),
            "description": e["description"],
            "amount_cents": e["amount_cents"],
            "incurred_on": e["incurred_on"],
        } for e in expenses],
        "recipes": [{k: v for k, v in r.items() if k != "id"} for r in recipes],
        "shopping_checks": [dict(r) for r in conn.execute(
            "SELECT key, amount FROM shopping_checks WHERE event_id = ?", (eid,))],
        "meals": [{
            "recipe": rname.get(m["recipe_id"]),
            "day": m["day"],
            "slot": m["slot"],
            "description": m["description"],
            "details": m["details"] or "",
            "link": m["link"],
            "cook": pname.get(m["cook_id"]) or None,
            "cook_group": m["cook_group"] or "",
            "items": meal_items.get(m["id"], []),
        } for m in meals if in_range(m["day"])],
        "shopping": [{"name": s["name"], "amount": s["amount"], "unit": s["unit"], "note": s["note"],
                      "checked": bool(s["checked"])} for s in conn.execute(
            "SELECT name, amount, unit, note, checked FROM shopping_items WHERE event_id = ? AND meal_id IS NULL ORDER BY id", (eid,))],
        "wish_lists": [l["name"] for l in lists],
        "wishes": [{
            "list": lname.get(w["list_id"]),
            "kind": w["kind"],
            "text": w["text"],
            "participant": pname.get(w["participant_id"]),
            "group": w["group_name"] or "",
            "done": bool(w["done"]),
        } for w in conn.execute("SELECT list_id, kind, text, participant_id, group_name, done FROM wishes "
                                "WHERE event_id = ? ORDER BY id", (eid,))],
        "presence": [{"participant": pname.get(r["participant_id"]), "day": r["day"], "from": r["time_from"], "to": r["time_to"]}
                     for r in conn.execute(
            "SELECT participant_id, day, time_from, time_to FROM presence WHERE event_id = ? ORDER BY day, participant_id", (eid,))
            if in_range(r["day"])],
        "rooms": [{"name": r["name"], "beds": r["beds"], "members": _members(conn, "room_members", "room_id", r["id"], pname)}
                  for r in conn.execute("SELECT * FROM rooms WHERE event_id = ? ORDER BY id", (eid,))],
        "rides": [{"driver": pname.get(r["driver_id"]), "direction": r["direction"], "origin": r["origin"],
                   "time": r["time"], "seats": r["seats"], "amount_cents": r["amount_cents"], "split": r["split"],
                   "members": _members(conn, "ride_members", "ride_id", r["id"], pname)}
                  for r in conn.execute("SELECT * FROM rides WHERE event_id = ? ORDER BY id", (eid,))],
    }


# ---------- Import ----------
def _text(value, max_len, field):
    s = str(value or "").strip()
    if not s:
        raise TransferError(f"{field} fehlt")
    if len(s) > max_len:
        raise TransferError(f"{field} ist zu lang")
    return s


def _opt(value, max_len):
    return str(value or "").strip()[:max_len]


def _link(value):
    """Nur http- und https-Links, alles andere entfällt."""
    s = _opt(value, 500)
    return s if re.match(r"^https?://", s) else ""


def _amount(value):
    """Menge eines Artikels: leer oder eine Zahl."""
    return None if value in (None, "") else _num(value, "Menge", 0, 1000000)


def _num(value, field, minimum, maximum):
    try:
        n = float(value)
    except (TypeError, ValueError):
        raise TransferError(f"{field}: Zahl erwartet")
    if not minimum <= n <= maximum:
        raise TransferError(f"{field} ist außerhalb des erlaubten Bereichs")
    return n


def _factor(value, name):
    n = _num(value, "Faktor", 0, 9)
    if not valid_factor(n):
        raise TransferError(f"Faktor von „{name}“ {FACTOR_ERROR}")
    return n


def _date(value, field):
    s = str(value or "").strip()
    if not s:
        return ""
    if not DATE_RE.match(s):
        raise TransferError(f"{field}: Datum im Format JJJJ-MM-TT erwartet, gefunden „{s}“")
    try:
        return datetime.date.fromisoformat(s).isoformat()
    except ValueError:
        raise TransferError(f"{field}: „{s}“ ist kein gültiges Datum")


def _items(data, key):
    value = data.get(key, [])
    if value is None:
        return []
    if not isinstance(value, list):
        raise TransferError(f"Abschnitt „{key}“ muss eine Liste sein")
    if len(value) > MAX_ITEMS:
        raise TransferError(f"Abschnitt „{key}“ hat zu viele Einträge")
    return value


def _entry(value, key):
    if not isinstance(value, dict):
        raise TransferError(f"Ein Eintrag in „{key}“ hat ein falsches Format")
    return value


def _cents(value):
    try:
        cents = int(value)
    except (TypeError, ValueError, OverflowError):
        raise TransferError("Betrag fehlt oder ist ungültig")
    if cents > MAX_AMOUNT_CENTS:
        raise TransferError("Ein Betrag ist zu groß (höchstens 1.000.000 €)")
    if cents < 0:
        raise TransferError("Betrag darf nicht negativ sein")
    return cents


def import_event(conn, data, target=None):
    """Legt eine Veranstaltung aus einem Export an und gibt ihre ID zurück.

    Ohne target: neue Veranstaltung. Mit target: alle Daten der bestehenden Veranstaltung werden ersetzt.
    Alles oder nichts: Bei einem Fehler wird nichts gespeichert.
    Die Zugangslinks werden hier NICHT erzeugt; das übernimmt der Aufrufer.
    """
    if not isinstance(data, dict) or data.get("format") != FORMAT:
        raise TransferError("Das ist keine DER-PLAN-Exportdatei.")
    version = data.get("version")
    if not isinstance(version, int) or version > VERSION:
        raise TransferError("Die Datei stammt von einer neueren Version von DER PLAN.")
    try:
        return _import(conn, data, target)
    except TransferError:
        conn.rollback()
        raise
    except sqlite3.IntegrityError:
        conn.rollback()
        raise TransferError("Die Datei enthält doppelte Namen (Teilnehmer, Kategorie oder Liste).")
    except (AttributeError, TypeError, ValueError, KeyError):
        conn.rollback()
        raise TransferError("Die Datei hat ein unerwartetes Format.")


WIPE_ORDER = ("room_members", "rooms", "ride_members", "rides", "presence", "wishes", "wish_lists", "shopping_items", "meals", "recipes", "shopping_checks", "expenses", "cost_categories", "participants")


def _import(conn, data, target=None):
    ev = data.get("event")
    if not isinstance(ev, dict):
        raise TransferError("Abschnitt „event“ fehlt")
    name = _text(ev.get("name"), 120, "Name der Veranstaltung")
    name = "".join(c if c.isprintable() else " " for c in name)
    df, dt = _date(ev.get("date_from"), "Von"), _date(ev.get("date_to"), "Bis")
    if bool(df) != bool(dt):
        raise TransferError("Von und Bis müssen gemeinsam angegeben sein")
    if df and dt and dt < df:
        raise TransferError("Das Enddatum liegt vor dem Startdatum")

    try:  # Dateien ohne Zeiten (ältere Exporte) bekommen die Standardzeiten
        meal_times = meal_times_column(clean_meal_times(ev["meal_times"])) if ev.get("meal_times") else ""
    except ValueError as e:
        raise TransferError(str(e))

    def in_range(day, field):
        if not df:
            raise TransferError(f"{field}: Die Veranstaltung hat keinen Zeitraum")
        if not (df <= day <= dt):
            raise TransferError(f"{field} {day} liegt außerhalb des Zeitraums der Veranstaltung")

    def ref(value, table, what):
        """Name -> ID. Leer ergibt None."""
        if value in (None, ""):
            return None
        if value not in table:
            raise TransferError(f"{what} „{value}“ kommt in der Datei nicht vor")
        return table[value]

    if target is None:
        eid = conn.execute("INSERT INTO events (name, date_from, date_to, meal_times) VALUES (?, ?, ?, ?)",
                           (name, df, dt, meal_times)).lastrowid
    else:
        eid = target
        conn.execute("UPDATE events SET name = ?, date_from = ?, date_to = ?, meal_times = ? WHERE id = ?",
                     (name, df, dt, meal_times, eid))
        for table in WIPE_ORDER:
            conn.execute(f"DELETE FROM {table} WHERE event_id = ?", (eid,))

    pid = {}
    for p in _items(data, "participants"):
        p = _entry(p, "participants")
        pname = _text(p.get("name"), 80, "Teilnehmer-Name")
        if pname in pid:
            raise TransferError(f"Teilnehmer „{pname}“ kommt doppelt vor")
        pid[pname] = conn.execute("INSERT INTO participants (event_id, name, group_name, factor) VALUES (?, ?, ?, ?)",
                                  (eid, pname, _opt(p.get("group"), 80), _factor(p.get("factor", 1), pname))).lastrowid

    cid = {}
    for c in _items(data, "categories"):
        c = _entry(c, "categories")
        cname = _text(c.get("name"), 80, "Kategoriename")
        mode = c.get("presence_mode") or "none"
        if mode not in PRESENCE_MODES:
            raise TransferError(f"Unbekannte Anwesenheitsart „{mode}“ bei „{cname}“")
        members = [ref(x, pid, "Teilnehmer") for x in (c.get("participants") or [])]
        cid[cname] = conn.execute(
            "INSERT INTO cost_categories (event_id, name, participant_ids, presence_mode) VALUES (?, ?, ?, ?)",
            (eid, cname, participants_json([m for m in members if m is not None]), mode)).lastrowid

    for e in _items(data, "expenses"):
        e = _entry(e, "expenses")
        cat = ref(e.get("category"), cid, "Kategorie")
        payer = ref(e.get("payer"), pid, "Zahlende Person")
        if cat is None or payer is None:
            raise TransferError("Eine Ausgabe hat keine Kategorie oder keine zahlende Person")
        incurred = _date(e.get("incurred_on"), "Datum der Ausgabe") or datetime.date.today().isoformat()
        conn.execute("INSERT INTO expenses (event_id, category_id, payer_id, description, amount_cents, incurred_on) "
                     "VALUES (?, ?, ?, ?, ?, ?)",
                     (eid, cat, payer, _opt(e.get("description"), 200), _cents(e.get("amount_cents")), incurred))

    lists = data.get("wish_lists")
    if lists is None:
        lists = []
    if not isinstance(lists, list):
        raise TransferError("Abschnitt „wish_lists“ muss eine Liste sein")
    lid = {}
    for pos, lname in enumerate(lists):
        lname = _text(lname, 80, "Listenname")
        lid[lname] = conn.execute("INSERT INTO wish_lists (event_id, name, position) VALUES (?, ?, ?)",
                                  (eid, lname, pos)).lastrowid

    rids = {}
    for r in _items(data, "recipes"):
        r = _entry(r, "recipes")
        rname = _text(r.get("name"), 150, "Rezeptname")
        rids[rname] = conn.execute(
            "INSERT INTO recipes (event_id, name, persons, link, details) VALUES (?, ?, ?, ?, ?)",
            (eid, rname, _num(r.get("persons"), "Personen", 0.1, 1000), _link(r.get("link")),
             _opt(r.get("details"), 2000))).lastrowid
        for i in _items(r, "items"):
            i = _entry(i, "items")
            amount = None if i.get("amount") is None else _num(i["amount"], "Menge", 0, 1000000)
            conn.execute("INSERT INTO recipe_items (recipe_id, amount, unit, name, note) VALUES (?, ?, ?, ?, ?)",
                         (rids[rname], amount, _opt(i.get("unit"), 20), _text(i.get("name"), 150, "Zutat"),
                          _opt(i.get("note"), 150)))
    for c in _items(data, "shopping_checks"):
        c = _entry(c, "shopping_checks")
        conn.execute("INSERT OR REPLACE INTO shopping_checks (event_id, key, amount) VALUES (?, ?, ?)",
                     (eid, _text(c.get("key"), 200, "Zutat"), _num(c.get("amount"), "Menge", 0, 1e12)))

    for m in _items(data, "meals"):
        m = _entry(m, "meals")
        day = _date(m.get("day"), "Tag")
        if not day:
            raise TransferError("Eine Mahlzeit hat kein Datum")
        in_range(day, "Mahlzeit am Tag")
        slot = m.get("slot")
        if slot not in MEAL_SLOTS:
            raise TransferError(f"Unbekannte Mahlzeit „{slot}“")
        cook_group = _opt(m.get("cook_group"), 80)
        cook = None if cook_group else ref(m.get("cook"), pid, "Koch")
        mid = conn.execute(
            "INSERT INTO meals (event_id, day, slot, description, details, link, cook_id, cook_group) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (eid, day, slot, _text(m.get("description"), 300, "Gericht"), "\n".join(filter(None, (_opt(m.get("details"), 2000), _opt(m.get("link"), 500)))),
             "", cook, cook_group)).lastrowid
        conn.execute("UPDATE meals SET recipe_id = ? WHERE id = ?", (ref(m.get("recipe"), rids, "Rezept"), mid))
        for it in _items(m, "items"):
            it = _entry(it, "items")
            conn.execute("INSERT INTO shopping_items (event_id, name, amount, unit, note, checked, meal_id) "
                         "VALUES (?, ?, ?, ?, ?, ?, ?)",
                         (eid, _text(it.get("name"), 150, "Artikel"), _amount(it.get("amount")), _opt(it.get("unit"), 20),
                          _opt(it.get("note"), 150), 1 if it.get("checked") else 0, mid))

    for s in _items(data, "shopping"):
        s = _entry(s, "shopping")
        conn.execute("INSERT INTO shopping_items (event_id, name, amount, unit, note, checked) VALUES (?, ?, ?, ?, ?, ?)",
                     (eid, _text(s.get("name"), 150, "Artikel"), _amount(s.get("amount")), _opt(s.get("unit"), 20),
                      _opt(s.get("note"), 150), 1 if s.get("checked") else 0))

    for w in _items(data, "wishes"):
        w = _entry(w, "wishes")
        lst = ref(w.get("list"), lid, "Liste")
        if lst is None:
            raise TransferError("Ein Wunsch hat keine Liste")
        if w.get("kind") not in (None, "bring", "wish"):
            raise TransferError(f"Unbekannte Art „{w.get('kind')}“ bei einem Wunsch")
        # Die Art ergibt sich aus der Person: mit Person = Packliste, ohne = Wunsch
        group = "" if w.get("kind") == "wish" else _opt(w.get("group"), 80)
        who = None if (w.get("kind") == "wish" or group) else ref(w.get("participant"), pid, "Teilnehmer")
        conn.execute("INSERT INTO wishes (event_id, list_id, kind, text, participant_id, group_name, done) "
                     "VALUES (?, ?, ?, ?, ?, ?, ?)",
                     (eid, lst, "bring" if (who or group) else "wish", _text(w.get("text"), 200, "Text"), who, group,
                      1 if ((who or group) and w.get("done")) else 0))

    for r in _items(data, "presence"):
        r = _entry(r, "presence")
        p = ref(r.get("participant"), pid, "Teilnehmer")
        day = _date(r.get("day"), "Anwesenheit")
        if p is None or not day:
            raise TransferError("Ein Anwesenheitseintrag ist unvollständig")
        in_range(day, "Anwesenheit am Tag")
        conn.execute("INSERT OR IGNORE INTO presence (event_id, participant_id, day) VALUES (?, ?, ?)", (eid, p, day))
        conn.execute("UPDATE presence SET time_from = ?, time_to = ? WHERE participant_id = ? AND day = ?",
                     (_opt(r.get("from"), 5), _opt(r.get("to"), 5), p, day))

    def members(item, table, key, new_id):
        for m in _items(item, "members"):
            m = _entry(m, "members")
            who = ref(m.get("participant"), pid, "Teilnehmer")
            if who is None:
                raise TransferError("Eine Zuordnung ist unvollständig")
            conn.execute(f"INSERT OR IGNORE INTO {table} (event_id, {key}, participant_id, persons) VALUES (?, ?, ?, ?)",
                         (eid, new_id, who, int(_num(m.get("persons"), "Personen", 1, 100))))

    for r in _items(data, "rooms"):
        r = _entry(r, "rooms")
        new = conn.execute("INSERT INTO rooms (event_id, name, beds) VALUES (?, ?, ?)",
                           (eid, _text(r.get("name"), 80, "Zimmer"), int(_num(r.get("beds"), "Betten", 1, 99)))).lastrowid
        members(r, "room_members", "room_id", new)

    for r in _items(data, "rides"):
        r = _entry(r, "rides")
        driver = ref(r.get("driver"), pid, "Teilnehmer")
        if driver is None or r.get("direction") not in ("hin", "rueck") or r.get("split") not in ("riders", "all"):
            raise TransferError("Eine Fahrt ist unvollständig")
        new = conn.execute(
            "INSERT INTO rides (event_id, driver_id, direction, origin, time, seats, amount_cents, split) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (eid, driver, r["direction"], _opt(r.get("origin"), 120), _opt(r.get("time"), 40),
             int(_num(r.get("seats"), "Plätze", 0, 60)), int(_num(r.get("amount_cents", 0), "Betrag", 0, MAX_AMOUNT_CENTS)),
             r["split"])).lastrowid
        members(r, "ride_members", "ride_id", new)

    conn.commit()
    return eid
