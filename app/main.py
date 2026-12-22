"""DER PLAN: Server nur mit Python-Standardbibliothek.

Zugang nur über den Magic-Link (Token in der URL). Der Server bietet keine Liste
oder Suche von Veranstaltungen. Neue Veranstaltungen legt man mit dem Geheimwort an
(oder importiert eine Exportdatei), die Links gehen ausschließlich per E-Mail an die angegebene Adresse.
"""
import datetime
import hmac
import json
import mimetypes
import os
import re
import sqlite3
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, unquote

from app import mail, retention, transfer
from app import supermarkt
from app.recipes import meal_persons, recipes_list, scaled, amount_text, shopping_ingredients, group_items
from app.costs import (balances, expense_shares, settle, participants_json, places, ride_shares,
                       valid_factor, FACTOR_ERROR, MAX_AMOUNT_CENTS)
from app.db import (connect, resolve, new_token, create_event, copy_structure, touch_event, read_link_token,
                    revoke_read_tokens, get_meal_times, clean_meal_times, meal_times_column, DEFAULT_MEAL_TIMES)

STATIC = Path(__file__).resolve().parent.parent / "static"
BOOT = str(int(time.time()))  # nach Neustart laden alle Clients einmal neu
REVISIONS = {}  # event_id -> Anzahl Änderungen seit dem Start
ROUTES = []  # (method, regex, handler, auth, write, body_limit)
LOCK = threading.Lock()  # eine SQLite-Verbindung für alle Anfragen
SECRET_LOCK = threading.Lock()  # schützt SECRET_FAILS
SECRET_FAILS = {}  # Absender -> Zeitpunkte der falschen Geheimwörter
SECRET_MAX_FAILS = 5  # so viele Fehlversuche je Absender ...
SECRET_WINDOW = 600  # ... in diesem Zeitraum (Sekunden), danach 429
MEAL_SLOTS = ("morgens", "mittags", "abends", "kuchen")
PRESENCE_MODES = ("none", "presence_days")
TRAVEL_CATEGORY = "Fahrtkosten"  # Name wie in static/js/views/kosten.js
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MAX_BODY = 1_000_000
MAX_IMPORT_BODY = 6_000_000
# Tabellen, deren IDs bei Zuordnungen geprüft werden
OWNED = {"expenses", "rooms", "rides", "participants", "wish_lists", "cost_categories", "meals", "recipes"}


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


def route(method, pattern, auth=True, write=False, limit=MAX_BODY, secret=False):
    def deco(fn):
        ROUTES.append((method, re.compile("^" + pattern + "$"), fn, auth, write, limit, secret))
        return fn
    return deco


def public_url():
    return os.environ.get("BASE_URL", "http://localhost:8080").rstrip("/")


def rows(conn, sql, args=()):
    return [dict(r) for r in conn.execute(sql, args).fetchall()]


def text(value, max_len=300, field="Text"):
    s = str(value or "").strip()
    if not s:
        raise ApiError(400, f"{field} fehlt")
    if len(s) > max_len:
        raise ApiError(400, f"{field} ist zu lang")
    return s


def optional_text(value, max_len=300, field="Text"):
    """Wie text(), aber leer ist erlaubt."""
    s = str(value or "").strip()
    if len(s) > max_len:
        raise ApiError(400, f"{field} ist zu lang")
    return s


def app_version():
    """Version des laufenden Images (vom Build aus dem Git-Tag gesetzt), lokal \"dev\"."""
    return os.environ.get("APP_VERSION", "").strip() or "dev"


def event_name(value):
    """Name einer Veranstaltung: eine Zeile ohne Steuerzeichen (er steht im Betreff der Mails)."""
    s = text(value, 120, "Name")
    if not s.isprintable():
        raise ApiError(400, "Der Name darf keine Zeilenumbrüche oder Steuerzeichen enthalten")
    return s


def euro_to_cents(value):
    s = str(value or "").replace("€", "").replace(" ", "").strip()
    if "," in s and "." in s:  # 1.234,50 -> 1234.50
        s = s.replace(".", "")
    s = s.replace(",", ".")
    try:
        cents = round(float(s) * 100)
    except (ValueError, OverflowError):
        raise ApiError(400, "Ungültiger Betrag")
    if cents > MAX_AMOUNT_CENTS:
        raise ApiError(400, "Der Betrag ist zu groß (höchstens 1.000.000 €)")
    if cents < 0:
        raise ApiError(400, "Betrag darf nicht negativ sein")
    return cents


def valid_date(value, field):
    s = str(value or "").strip()
    if not s:
        return ""
    if not DATE_RE.match(s):
        raise ApiError(400, f"{field}: Datum im Format JJJJ-MM-TT")
    try:
        datetime.date.fromisoformat(s)
    except ValueError:
        raise ApiError(400, f"{field} ist kein gültiges Datum")
    return s


def check_in_event(conn, eid, day, field):
    row = conn.execute("SELECT date_from, date_to FROM events WHERE id = ?", (eid,)).fetchone()
    if not row["date_from"] or not row["date_to"]:
        raise ApiError(400, "Bitte zuerst den Zeitraum der Veranstaltung unter Einstellungen festlegen.")
    if not (row["date_from"] <= day <= row["date_to"]):
        raise ApiError(400, f"{field} liegt außerhalb des Zeitraums der Veranstaltung")


def safe_link(value):
    s = str(value or "").strip()[:500]
    if s and not re.match(r"^https?://", s):
        raise ApiError(400, "Der Link muss mit http:// oder https:// beginnen")
    return s


def own_id(conn, table, eid, value, what, required=True):
    """Prüft, dass eine ID zu dieser Veranstaltung gehört. Leer ergibt None (wenn nicht erforderlich)."""
    if table not in OWNED:
        raise ValueError(table)
    if value in (None, ""):
        if required:
            raise ApiError(400, f"{what} fehlt")
        return None
    try:
        n = int(value)
    except (TypeError, ValueError):
        raise ApiError(400, f"Ungültige Auswahl: {what}")
    if not conn.execute(f"SELECT 1 FROM {table} WHERE id = ? AND event_id = ?", (n, eid)).fetchone():
        raise ApiError(400, f"{what} gehört nicht zu dieser Veranstaltung")
    return n


def number(value, field, minimum, maximum):
    try:
        n = float(str(value).replace(",", "."))
    except ValueError:
        raise ApiError(400, f"{field}: Zahl erwartet")
    if not minimum <= n <= maximum:
        raise ApiError(400, f"{field} muss zwischen {minimum} und {maximum} liegen")
    return n


def factor_value(value):
    n = number(value, "Faktor/Personen", 0, 9)
    if not valid_factor(n):
        raise ApiError(400, f"Faktor/Personen {FACTOR_ERROR}")
    return n


def participant_or_none(conn, eid, value):
    return own_id(conn, "participants", eid, value, "Teilnehmer", required=False)


def extract_token(value):
    """Akzeptiert einen Token oder einen kompletten Link (.../<Code> oder ?t=)."""
    value = (value or "").strip()
    m = re.search(r"[?&]t=([^&#]+)", value)
    if m:
        return unquote(m.group(1))
    return value.split("#")[0].split("?")[0].rstrip("/").rsplit("/", 1)[-1]


def mail_body(name, write_link, read_link):
    return (f"Hallo,\n\nfür „{name}“ wurde ein Zugang in DER PLAN angelegt.\n\n"
            f"Schreib-Link (kann alles ändern):\n{write_link}\n\n"
            f"Lese-Link (nur anzeigen):\n{read_link}\n\n"
            "Der Link ist die einzige Anmeldung. Bitte als Lesezeichen speichern und nicht öffentlich teilen. "
            "Wer den Schreib-Link hat, kann die Veranstaltung ändern oder löschen.\n\nDER PLAN")


def client_address(handler):
    """Absender für die Bremse beim Geheimwort. Mit TRUST_PROXY zählt der letzte Eintrag in
    X-Forwarded-For, also der, den der eigene Reverse-Proxy angehängt hat."""
    if os.environ.get("TRUST_PROXY", "").strip().lower() in ("1", "true", "on", "yes"):
        forwarded = handler.headers.get("X-Forwarded-For", "").split(",")[-1].strip()
        if forwarded:
            return forwarded
    return handler.client_address[0]


def check_secret(d, client):
    """Geheimwort prüfen. Läuft VOR der globalen Sperre, damit die Bremse niemanden sonst aufhält.
    Nach zu vielen Fehlversuchen wird der Absender eine Zeit lang abgewiesen."""
    expected = os.environ.get("CREATE_SECRET", "")
    if not expected:
        raise ApiError(403, "Anlegen ist deaktiviert (CREATE_SECRET nicht gesetzt).")
    with SECRET_LOCK:
        now = time.monotonic()
        for key in list(SECRET_FAILS):
            SECRET_FAILS[key] = [t for t in SECRET_FAILS[key] if now - t < SECRET_WINDOW]
            if not SECRET_FAILS[key]:
                del SECRET_FAILS[key]
        if len(SECRET_FAILS.get(client, ())) >= SECRET_MAX_FAILS:
            raise ApiError(429, "Zu viele Fehlversuche. Bitte in einigen Minuten erneut versuchen.")
        if hmac.compare_digest(str(d.get("secret", "")).encode(), expected.encode()):
            return
        SECRET_FAILS.setdefault(client, []).append(now)
    time.sleep(1)  # bremst das Raten des Geheimworts
    raise ApiError(403, "Geheimwort falsch.")


def authorize_create(conn, d):
    """Mailversand, E-Mail-Adresse und Tageslimit prüfen. Gibt die Adresse zurück."""
    if not mail.configured():
        raise ApiError(503, "E-Mail-Versand ist nicht konfiguriert. Veranstaltungen können nicht angelegt werden.")
    limit = int(os.environ.get("MAX_EVENTS_PER_DAY", "10"))
    recent = conn.execute("SELECT COUNT(*) FROM events WHERE created_at >= datetime('now', '-1 day')").fetchone()[0]
    if recent >= limit:
        raise ApiError(429, "Tageslimit für neue Veranstaltungen erreicht. Bitte später erneut versuchen.")
    email = str(d.get("email", "")).strip()
    if len(email) > 254 or not EMAIL_RE.match(email):
        raise ApiError(400, "Bitte eine gültige E-Mail-Adresse angeben.")
    return email


def wants_keep(d):
    """Optional: die Adresse für den Export vor der automatischen Löschung speichern."""
    return str(d.get("keep_email", "")).strip().lower() in ("1", "true", "on", "yes")


def finish_create(ctx, eid, email, keep=False):
    """Erzeugt die Links. Der Versand wird in ctx["after"] hinterlegt und läuft nach Freigabe der Sperre.
    Schlägt er fehl, wird die Veranstaltung wieder gelöscht. Die Adresse wird nur gespeichert, wenn keep gesetzt ist."""
    conn = ctx["conn"]
    name = conn.execute("SELECT name FROM events WHERE id = ?", (eid,)).fetchone()["name"]
    if keep:
        conn.execute("UPDATE events SET contact_email = ? WHERE id = ?", (email, eid))
        conn.commit()
    wt, rt = new_token(conn, eid, "write"), new_token(conn, eid, "read")
    base = public_url()

    def send():
        try:
            mail.send(email, f"DER PLAN: Zugang zu „{name}“", mail_body(name, f"{base}/{wt}", f"{base}/{rt}"))
        except Exception as e:
            with LOCK:
                conn.execute("DELETE FROM events WHERE id = ?", (eid,))
                conn.commit()
            sys.stderr.write(f"Zugangsmail fehlgeschlagen: {e!r}\n")
            raise ApiError(502, "Die E-Mail konnte nicht gesendet werden. Bitte später erneut versuchen.")

    ctx["after"] = send
    return {"ok": True, "message": "Der Zugang wurde per E-Mail gesendet."}


# ---------- Veranstaltungen ----------
@route("GET", r"/api/version", auth=False)
def version_info(ctx, _):
    """Nur die Version des Images, ohne Anmeldung (für das Seitenmenü, auch auf der Startseite)."""
    return {"app_version": app_version()}


@route("POST", r"/api/events", auth=False, secret=True)
def create_event_route(ctx, _):
    d, conn = ctx["body"], ctx["conn"]
    email = authorize_create(conn, d)
    name = event_name(d.get("name"))
    df, dt = valid_date(d.get("date_from"), "Von"), valid_date(d.get("date_to"), "Bis")
    if bool(df) != bool(dt):
        raise ApiError(400, "Bitte Von und Bis gemeinsam angeben oder beide leer lassen.")
    if df and dt and dt < df:
        raise ApiError(400, "Das Enddatum liegt vor dem Startdatum")
    src = None
    copy_from = extract_token(str(d.get("copy_token", "")))
    if copy_from:
        src = resolve(conn, copy_from)
        if not src:
            raise ApiError(400, "Der Link für die Vorlage ist ungültig.")
    eid = create_event(conn, name, df, dt)
    if src:
        copy_structure(conn, src["event_id"], eid)
    return finish_create(ctx, eid, email, wants_keep(d))


@route("POST", r"/api/import", auth=False, limit=MAX_IMPORT_BODY, secret=True)
def import_route(ctx, _):
    d, conn = ctx["body"], ctx["conn"]
    email = authorize_create(conn, d)
    try:
        eid = transfer.import_event(conn, d.get("data"))
    except transfer.TransferError as e:
        raise ApiError(400, str(e))
    return finish_create(ctx, eid, email, wants_keep(d))


@route("GET", r"/api/event")
def event_info(ctx, _):
    conn = ctx["conn"]
    e = conn.execute(
        "SELECT id, name, date_from, date_to, created_at, last_access, contact_email FROM events WHERE id = ?",
        (ctx["eid"],)).fetchone()
    until = retention.delete_on(e["last_access"], e["created_at"])
    info = {"id": e["id"], "name": e["name"], "date_from": e["date_from"], "date_to": e["date_to"],
            "role": ctx["role"], "last_access": retention.last_use(e["last_access"], e["created_at"]).isoformat(),
            "delete_on": until.isoformat(), "days_left": (until - datetime.date.today()).days,
            "has_contact_email": bool(e["contact_email"]), "app_version": app_version(),
            "meal_times": get_meal_times(conn, ctx["eid"]), "meal_times_default": DEFAULT_MEAL_TIMES}
    if ctx["role"] == "write":  # Adresse und Lese-Link sieht nur, wer schreiben darf
        info["contact_email"] = e["contact_email"]
        token = read_link_token(conn, ctx["eid"])
        info["read_url"] = f"{public_url()}/{token}" if token else None
    return info


def check_range_change(conn, eid, df, dt):
    """Verhindert, dass Anwesenheiten oder Essen durch einen neuen Zeitraum herausfallen. Einträge, die
    schon vorher außerhalb lagen, zählen nicht: Sie ließen sich in der Oberfläche nicht entfernen."""
    old = conn.execute("SELECT date_from, date_to FROM events WHERE id = ?", (eid,)).fetchone()
    found = []
    for table, label in (("presence", "Anwesenheit"), ("meals", "Essen")):
        days = [r["day"] for r in conn.execute(f"SELECT DISTINCT day FROM {table} WHERE event_id = ? ORDER BY day",
                                               (eid,))]
        lost = [d for d in days if old["date_from"] <= d <= old["date_to"] and not (df and df <= d <= dt)]
        if lost:
            dates = ", ".join(datetime.date.fromisoformat(d).strftime("%d.%m.") for d in lost[:5])
            found.append(f"{label} ({dates}{' …' if len(lost) > 5 else ''})")
    if found:
        raise ApiError(400, f"Außerhalb des neuen Zeitraums gibt es noch Einträge: {' und '.join(found)}. "
                            "Bitte zuerst entfernen.")


@route("PATCH", r"/api/event", write=True)
def update_event(ctx, _):
    d, conn, eid = ctx["body"], ctx["conn"], ctx["eid"]
    name = event_name(d.get("name"))
    df, dt = valid_date(d.get("date_from"), "Von"), valid_date(d.get("date_to"), "Bis")
    if bool(df) != bool(dt):
        raise ApiError(400, "Bitte Von und Bis gemeinsam angeben")
    if df and dt and dt < df:
        raise ApiError(400, "Das Enddatum liegt vor dem Startdatum")
    check_range_change(conn, eid, df, dt)
    conn.execute("UPDATE events SET name = ?, date_from = ?, date_to = ? WHERE id = ?", (name, df, dt, eid))
    conn.commit()
    return event_info(ctx, None)


@route("PATCH", r"/api/event/meal-times", write=True)
def set_meal_times(ctx, _):
    """Uhrzeiten der Mahlzeiten setzen. Mit {"reset": true} gelten wieder die Standardzeiten."""
    d = ctx["body"]
    try:
        times = dict(DEFAULT_MEAL_TIMES) if d.get("reset") else clean_meal_times(d)
    except ValueError as e:
        raise ApiError(400, str(e))
    ctx["conn"].execute("UPDATE events SET meal_times = ? WHERE id = ?", (meal_times_column(times), ctx["eid"]))
    ctx["conn"].commit()
    return event_info(ctx, None)


@route("POST", r"/api/event/share-link", write=True)
def share_read_link(ctx, _):
    """Neuer Nur-Lesen-Link. Der bisherige Nur-Lesen-Link wird dabei ungültig (nur einer ist aktiv)."""
    conn, eid = ctx["conn"], ctx["eid"]
    revoke_read_tokens(conn, eid)
    token = new_token(conn, eid, "read")
    return {"url": f"{public_url()}/{token}"}


@route("PATCH", r"/api/event/contact", write=True)
def set_contact_email(ctx, _):
    """Adresse für den Export vor der automatischen Löschung setzen oder (leer) entfernen."""
    email = str(ctx["body"].get("email", "")).strip()
    if email and (len(email) > 254 or not EMAIL_RE.match(email)):
        raise ApiError(400, "Bitte eine gültige E-Mail-Adresse angeben.")
    ctx["conn"].execute("UPDATE events SET contact_email = ? WHERE id = ?", (email, ctx["eid"]))
    ctx["conn"].commit()
    return event_info(ctx, None)


@route("DELETE", r"/api/event", write=True)
def delete_event(ctx, _):
    ctx["conn"].execute("DELETE FROM events WHERE id = ?", (ctx["eid"],))
    ctx["conn"].commit()
    return {"deleted": True}


@route("POST", r"/api/event/import", write=True, limit=MAX_IMPORT_BODY)
def replace_event_route(ctx, _):
    """Ersetzt alle Daten dieser Veranstaltung durch eine Exportdatei. Keine Links und keine Mail nötig."""
    try:
        transfer.import_event(ctx["conn"], ctx["body"].get("data"), target=ctx["eid"])
    except transfer.TransferError as e:
        raise ApiError(400, str(e))
    return event_info(ctx, None)


@route("GET", r"/api/export")
def export_route(ctx, _):
    return transfer.export_event(ctx["conn"], ctx["eid"])


@route("GET", r"/api/revision")
def revision(ctx, _):
    return {"revision": f"{BOOT}-{REVISIONS.get(ctx['eid'], 0)}"}


# ---------- Teilnehmer (einzige Personenliste) ----------
def participants_list(conn, eid):
    return rows(conn, "SELECT id, name, group_name, factor FROM participants WHERE event_id = ? "
                      "ORDER BY group_name, name", (eid,))


@route("GET", r"/api/participants")
def get_participants(ctx, _):
    return participants_list(ctx["conn"], ctx["eid"])


def join_travel_category(conn, eid, pid):
    """Neue Teilnehmer kommen in die Kategorie „Fahrtkosten“, falls es sie gibt (dort sind alle beteiligt)."""
    cat = conn.execute("SELECT id, participant_ids FROM cost_categories WHERE event_id = ? AND name = ?",
                       (eid, TRAVEL_CATEGORY)).fetchone()
    if cat:
        conn.execute("UPDATE cost_categories SET participant_ids = ? WHERE id = ?",
                     (participants_json(json.loads(cat["participant_ids"]) + [pid]), cat["id"]))


@route("POST", r"/api/participants", write=True)
def add_participant(ctx, _):
    d, conn = ctx["body"], ctx["conn"]
    try:
        cur = conn.execute("INSERT INTO participants (event_id, name, group_name, factor) VALUES (?, ?, ?, ?)",
                     (ctx["eid"], text(d.get("name"), 80, "Name"), str(d.get("group_name", "")).strip()[:80],
                      factor_value(1 if d.get("factor") in (None, "") else d["factor"])))
    except sqlite3.IntegrityError:
        raise ApiError(400, "Diesen Teilnehmer gibt es schon.")
    join_travel_category(conn, ctx["eid"], cur.lastrowid)
    conn.commit()
    return participants_list(conn, ctx["eid"])


@route("PATCH", r"/api/participants/(\d+)", write=True)
def update_participant(ctx, match):
    d, conn, eid = ctx["body"], ctx["conn"], ctx["eid"]
    pid = own_id(conn, "participants", eid, match.group(1), "Teilnehmer")
    if d.get("factor") not in (None, ""):
        # Ein unveränderter Altwert bleibt erlaubt, damit sich Name und Gruppe weiter ändern lassen
        old = conn.execute("SELECT factor FROM participants WHERE id = ?", (pid,)).fetchone()["factor"]
        factor = number(d["factor"], "Faktor/Personen", 0, 1000)
        if factor != old:
            factor = factor_value(factor)
        conn.execute("UPDATE participants SET factor = ? WHERE id = ? AND event_id = ?", (factor, pid, eid))
    try:
        conn.execute("UPDATE participants SET name = ?, group_name = ? WHERE id = ? AND event_id = ?",
                     (text(d.get("name"), 80, "Name"), str(d.get("group_name", "")).strip()[:80], pid, eid))
    except sqlite3.IntegrityError:
        raise ApiError(400, "Diesen Namen gibt es schon.")
    conn.commit()
    return participants_list(conn, eid)


@route("DELETE", r"/api/participants/(\d+)", write=True)
def delete_participant(ctx, match):
    conn, eid = ctx["conn"], ctx["eid"]
    pid = own_id(conn, "participants", eid, match.group(1), "Teilnehmer")
    if conn.execute("SELECT 1 FROM expenses WHERE payer_id = ?", (pid,)).fetchone():
        raise ApiError(400, "Der Teilnehmer hat Ausgaben als Zahlende. Erst die Ausgaben löschen.")
    if conn.execute("SELECT 1 FROM rides WHERE driver_id = ? AND amount_cents > 0", (pid,)).fetchone():
        raise ApiError(400, "Der Teilnehmer ist Fahrer einer Fahrt mit Kosten. Erst die Fahrt ändern.")
    for c in conn.execute("SELECT id, participant_ids FROM cost_categories WHERE event_id = ?", (eid,)).fetchall():
        parts = [x for x in json.loads(c["participant_ids"]) if x != pid]
        conn.execute("UPDATE cost_categories SET participant_ids = ? WHERE id = ?", (json.dumps(parts), c["id"]))
    conn.execute("DELETE FROM participants WHERE id = ? AND event_id = ?", (pid, eid))
    conn.commit()
    return participants_list(conn, eid)


# ---------- Kosten ----------
def presence_map(conn, eid):
    out = {}
    for r in conn.execute("SELECT participant_id, day FROM presence WHERE event_id = ?", (eid,)):
        out.setdefault(r["participant_id"], set()).add(r["day"])
    return out


def cost_state(conn, eid):
    people = participants_list(conn, eid)
    cats = rows(conn, "SELECT id, name, participant_ids, presence_mode FROM cost_categories WHERE event_id = ? "
                      "ORDER BY name", (eid,))
    for c in cats:
        c["participant_ids"] = json.loads(c["participant_ids"])
    exps = rows(conn, "SELECT id, category_id, payer_id, description, amount_cents, incurred_on "
                      "FROM expenses WHERE event_id = ? ORDER BY incurred_on, id", (eid,))
    cat_map = {c["id"]: {"participants": c["participant_ids"], "presence_mode": c["presence_mode"]} for c in cats}
    bal = balances([p["id"] for p in people], cat_map, exps, presence_map(conn, eid),
                   {p["id"]: p["factor"] for p in people})
    rides = rides_list(conn, eid)
    ride_unassigned = 0
    for r in rides:
        shares = ride_shares(r, rides, {p["id"]: p["factor"] for p in people})
        if not shares:
            ride_unassigned += r["amount_cents"]
            continue
        bal[r["driver_id"]] += r["amount_cents"]
        for pid, share in shares.items():
            bal[pid] -= share
    names = {p["id"]: p["name"] for p in people}
    factors = {p["id"]: p["factor"] for p in people}
    unassigned = sum(e["amount_cents"] for e in exps
                     if not expense_shares(e, cat_map[e["category_id"]], {}, factors))
    return {
        "unassigned_cents": unassigned + ride_unassigned,
        "rides": rides,
        "persons": people,
        "categories": cats,
        "expenses": exps,
        "balances": [{"person_id": k, "name": names.get(k, "?"), "balance_cents": v}
                     for k, v in sorted(bal.items(), key=lambda kv: names.get(kv[0], ""))],
        "transfers": [{"from": names[t["from"]], "to": names[t["to"]], "amount_cents": t["amount_cents"]}
                      for t in settle(bal)],
    }


@route("GET", r"/api/costs")
def costs(ctx, _):
    return cost_state(ctx["conn"], ctx["eid"])


@route("POST", r"/api/costs/expenses", write=True)
def add_expense(ctx, _):
    conn, d, eid = ctx["conn"], ctx["body"], ctx["eid"]
    cat = own_id(conn, "cost_categories", eid, d.get("category_id"), "Kategorie")
    payer = own_id(conn, "participants", eid, d.get("payer_id"), "Zahlende Person")
    conn.execute("INSERT INTO expenses (event_id, category_id, payer_id, description, amount_cents, incurred_on) "
                 "VALUES (?, ?, ?, ?, ?, COALESCE(NULLIF(?, ''), date('now')))",
                 (eid, cat, payer, text(d.get("description", ""), 200, "Beschreibung"),
                  euro_to_cents(d.get("amount")), valid_date(d.get("incurred_on"), "Datum")))
    conn.commit()
    return cost_state(conn, eid)


@route("PUT", r"/api/costs/expenses/(\d+)", write=True)
def update_expense(ctx, match):
    conn, d, eid = ctx["conn"], ctx["body"], ctx["eid"]
    item = own_id(conn, "expenses", eid, match.group(1), "Ausgabe")
    cat = own_id(conn, "cost_categories", eid, d.get("category_id"), "Kategorie")
    payer = own_id(conn, "participants", eid, d.get("payer_id"), "Zahlende Person")
    conn.execute("UPDATE expenses SET category_id = ?, payer_id = ?, description = ?, amount_cents = ?, "
                 "incurred_on = COALESCE(NULLIF(?, ''), incurred_on) WHERE id = ?",
                 (cat, payer, text(d.get("description", ""), 200, "Beschreibung"),
                  euro_to_cents(d.get("amount")), valid_date(d.get("incurred_on"), "Datum"), item))
    conn.commit()
    return cost_state(conn, eid)


@route("DELETE", r"/api/costs/expenses/(\d+)", write=True)
def delete_expense(ctx, match):
    ctx["conn"].execute("DELETE FROM expenses WHERE id = ? AND event_id = ?", (int(match.group(1)), ctx["eid"]))
    ctx["conn"].commit()
    return cost_state(ctx["conn"], ctx["eid"])


@route("PUT", r"/api/costs/categories/(\d+)", write=True)
def update_category(ctx, match):
    conn, d, eid = ctx["conn"], ctx["body"], ctx["eid"]
    cid = own_id(conn, "cost_categories", eid, match.group(1), "Kategorie")
    cur = conn.execute("SELECT name, participant_ids, presence_mode FROM cost_categories WHERE id = ?", (cid,)).fetchone()
    name = text(d["name"], 80, "Name") if "name" in d else cur["name"]
    mode = d.get("presence_mode", cur["presence_mode"])
    if mode not in PRESENCE_MODES:
        raise ApiError(400, "Ungültige Anwesenheitsart")
    if "participant_ids" in d:
        parts = [own_id(conn, "participants", eid, x, "Teilnehmer") for x in (d.get("participant_ids") or [])]
        parts_json = participants_json(parts)
    else:
        parts_json = cur["participant_ids"]
    try:
        conn.execute("UPDATE cost_categories SET name = ?, participant_ids = ?, presence_mode = ? WHERE id = ?",
                     (name, parts_json, mode, cid))
    except sqlite3.IntegrityError:
        raise ApiError(400, "Diese Kategorie gibt es schon.")
    conn.commit()
    return cost_state(conn, eid)


@route("POST", r"/api/costs/categories", write=True)
def add_category(ctx, _):
    conn = ctx["conn"]
    try:
        conn.execute("INSERT INTO cost_categories (event_id, name, participant_ids) VALUES (?, ?, '[]')",
                     (ctx["eid"], text(ctx["body"].get("name"), 80, "Name")))
    except sqlite3.IntegrityError:
        raise ApiError(400, "Diese Kategorie gibt es schon.")
    conn.commit()
    return cost_state(conn, ctx["eid"])


@route("DELETE", r"/api/costs/categories/(\d+)", write=True)
def delete_category(ctx, match):
    conn, eid = ctx["conn"], ctx["eid"]
    cid = own_id(conn, "cost_categories", eid, match.group(1), "Kategorie")
    if conn.execute("SELECT 1 FROM expenses WHERE category_id = ?", (cid,)).fetchone():
        raise ApiError(400, "In dieser Kategorie gibt es Ausgaben. Erst die Ausgaben löschen.")
    conn.execute("DELETE FROM cost_categories WHERE id = ? AND event_id = ?", (cid, eid))
    conn.commit()
    return cost_state(conn, eid)


# ---------- Einkauf ----------
SHOP_SQL = ("SELECT s.id, s.name, s.amount, s.unit, s.note, s.checked, s.meal_id, m.day AS meal_day, m.slot AS meal_slot, "
            "m.description AS meal_description FROM shopping_items s "
            "LEFT JOIN meals m ON m.id = s.meal_id WHERE s.event_id = ? ORDER BY s.checked, s.id")


def shopping_list(conn, eid):
    """Eigene Artikel und Zutaten aus Rezepten, nach Kategorien des Katalogs gruppiert (erledigte nach unten)."""
    items = rows(conn, SHOP_SQL, (eid,))
    for it in items:
        it["category"] = supermarkt.category(supermarkt.find(it["name"]))
        it["quantity"] = amount_text(it["amount"], it["unit"])
    items += shopping_ingredients(conn, eid)
    items.sort(key=lambda x: (x["category"]["sort"], bool(x["checked"]), x["name"].casefold()))
    return group_items(items)


def catalog_item(d, field, keep=frozenset()):
    """Produkt, Menge und Einheit einer Eingabe prüfen, als (Name, Menge, Einheit).

    Der Name muss im Katalog stehen und wird in dessen Schreibweise gespeichert. Mit Menge ist nur eine Einheit
    erlaubt, die der Katalog für das Produkt vorsieht. Ohne Menge entfällt die Einheit.
    keep: bereits gespeicherte (Name, Einheit)-Paare, klein geschrieben. Sie dürfen unverändert bleiben, auch wenn
    sie nach dem Katalog nicht mehr passen (Bestandsschutz)."""
    raw_name = text(d.get("name"), 150, field)
    amount = d.get("amount")
    amount = None if amount in (None, "") else number(amount, "Menge", 0, 1000000)
    unit = str(d.get("unit") or "").strip()[:20]
    product = supermarkt.find(raw_name)
    if product:
        name = product["name"]
    elif raw_name.casefold() in {n for n, _ in keep}:
        name = raw_name
    else:
        raise ApiError(400, f"„{raw_name}“ steht nicht im Katalog. Bitte einen Vorschlag aus der Liste wählen.")
    if amount is None:
        return name, None, ""
    label = supermarkt.unit_label(unit)
    if (raw_name.casefold(), unit.casefold()) in keep or (name.casefold(), unit.casefold()) in keep:
        return name, amount, label if label is not None else unit
    if product:
        allowed = supermarkt.allowed_units(product)
        if label == "" and "Stück" in allowed:
            label = "Stück"
        if label in allowed:
            return name, amount, label
        if not unit:
            raise ApiError(400, f"Bitte für „{name}“ eine Einheit wählen: {', '.join(allowed)}.")
        raise ApiError(400, f"„{name}“ gibt es nicht in der Einheit „{unit}“. Möglich: {', '.join(allowed)}.")
    if label is None:
        raise ApiError(400, f"Die Einheit „{unit}“ ist unbekannt. Bitte eine Einheit aus der Liste wählen.")
    return name, amount, label


@route("GET", r"/api/supermarkt")
def catalog(ctx, _):
    """Produktkatalog für die Vorschläge im Frontend."""
    return supermarkt.suggestions()


@route("PUT", r"/api/shopping/ingredient", write=True)
def check_ingredient(ctx, _):
    d, conn, eid = ctx["body"], ctx["conn"], ctx["eid"]
    line = next((x for x in shopping_ingredients(conn, eid) if x["key"] == d.get("key")), None)
    if not line:
        raise ApiError(404, "Nicht gefunden")
    conn.execute("DELETE FROM shopping_checks WHERE event_id = ? AND key = ?", (eid, line["key"]))
    if d.get("checked"):
        conn.execute("INSERT INTO shopping_checks (event_id, key, amount) VALUES (?, ?, ?)",
                     (eid, line["key"], line["amount"]))
    conn.commit()
    return shopping_list(conn, eid)


@route("GET", r"/api/shopping")
def shopping(ctx, _):
    return shopping_list(ctx["conn"], ctx["eid"])


@route("POST", r"/api/shopping", write=True)
def add_shopping(ctx, _):
    d, conn, eid = ctx["body"], ctx["conn"], ctx["eid"]
    name, amount, unit = catalog_item(d, "Artikel")
    conn.execute("INSERT INTO shopping_items (event_id, name, amount, unit, note) VALUES (?, ?, ?, ?, ?)",
                 (eid, name, amount, unit, str(d.get("note", "")).strip()[:150]))
    conn.commit()
    return shopping_list(conn, eid)


@route("PATCH", r"/api/shopping/(\d+)", write=True)
def update_shopping(ctx, match):
    d, conn, eid = ctx["body"], ctx["conn"], ctx["eid"]
    cur = conn.execute("SELECT * FROM shopping_items WHERE id = ? AND event_id = ?", (int(match.group(1)), eid)).fetchone()
    if not cur:
        raise ApiError(404, "Nicht gefunden")
    name, amount, unit = cur["name"], cur["amount"], cur["unit"]
    if any(k in d for k in ("name", "amount", "unit")):
        merged = {k: d[k] if k in d else cur[k] for k in ("name", "amount", "unit")}
        name, amount, unit = catalog_item(merged, "Artikel", {(cur["name"].casefold(), cur["unit"].casefold())})
    note = str(d["note"]).strip()[:150] if "note" in d else cur["note"]
    checked = (1 if d.get("checked") else 0) if "checked" in d else cur["checked"]
    conn.execute("UPDATE shopping_items SET name = ?, amount = ?, unit = ?, note = ?, checked = ? WHERE id = ?",
                 (name, amount, unit, note, checked, cur["id"]))
    conn.commit()
    return shopping_list(conn, eid)


@route("DELETE", r"/api/shopping/(\d+)", write=True)
def delete_shopping(ctx, match):
    ctx["conn"].execute("DELETE FROM shopping_items WHERE id = ? AND event_id = ?", (int(match.group(1)), ctx["eid"]))
    ctx["conn"].commit()
    return shopping_list(ctx["conn"], ctx["eid"])


# ---------- Essensplan (Gericht, Koch und Einkaufsliste je Mahlzeit) ----------
MEALS_SQL = ("SELECT m.id, m.day, m.slot, m.description, m.details, m.link, m.cook_id, m.cook_group, m.recipe_id, "
             "COALESCE(NULLIF(m.cook_group, ''), NULLIF(pa.group_name, ''), pa.name) AS cook_name, "
             "pa.group_name AS cook_participant_group "
             "FROM meals m LEFT JOIN participants pa ON pa.id = m.cook_id WHERE m.event_id = ? ORDER BY m.day, m.id")


def meals_list(conn, eid):
    meals = rows(conn, MEALS_SQL, (eid,))
    by_meal = {}
    for it in rows(conn, "SELECT id, meal_id, name, amount, unit, note, checked FROM shopping_items "
                         "WHERE event_id = ? AND meal_id IS NOT NULL ORDER BY id", (eid,)):
        it["quantity"] = amount_text(it["amount"], it["unit"])
        by_meal.setdefault(it.pop("meal_id"), []).append(it)
    for m in meals:
        m["items"] = by_meal.get(m["id"], [])
    recipes = {r["id"]: r for r in recipes_list(conn, eid)}
    persons = meal_persons(conn, eid)
    for m in meals:
        recipe = recipes.get(m["recipe_id"])
        if recipe:
            # None: an dem Tag ist noch niemand eingetragen. 0: zu dieser Mahlzeit ist niemand da.
            m["persons"] = persons.get(m["day"], {}).get(m["slot"])
            m["recipe"] = recipe
            m["ingredients"] = [{"name": i["name"], "quantity": amount_text(i["amount"], i["unit"]), "note": i["note"]}
                                for i in scaled(recipe, m["persons"])]
    return meals


def meal_day_slot(conn, eid, d, current=None):
    """Tag und Mahlzeit prüfen. Gibt (day, slot) zurück."""
    day = valid_date(text(d.get("day"), 10, "Tag"), "Tag")
    check_in_event(conn, eid, day, "Tag")
    slot = d.get("slot", current["slot"] if current else None)
    if slot not in MEAL_SLOTS:
        raise ApiError(400, "Ungültige Mahlzeit")
    return day, slot


@route("GET", r"/api/meals")
def meals(ctx, _):
    return meals_list(ctx["conn"], ctx["eid"])


@route("POST", r"/api/meals", write=True)
def add_meal(ctx, _):
    d, conn, eid = ctx["body"], ctx["conn"], ctx["eid"]
    day, slot = meal_day_slot(conn, eid, d)
    cook, cook_group = bringer(conn, eid, d.get("cook_id"), d.get("cook_group"))
    rid = own_id(conn, "recipes", eid, d.get("recipe_id"), "Rezept", required=False)
    description = str(d.get("description") or "").strip()
    if rid and not description:
        description = conn.execute("SELECT name FROM recipes WHERE id = ?", (rid,)).fetchone()[0]
    conn.execute("INSERT INTO meals (event_id, day, slot, description, details, link, cook_id, cook_group, recipe_id) "
                 "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                 (eid, day, slot, text(description, 300, "Gericht"),
                  optional_text(d.get("details"), 2000, "Details"), safe_link(d.get("link")),
                  cook, cook_group, rid))
    conn.commit()
    return meals_list(conn, eid)


@route("PATCH", r"/api/meals/(\d+)", write=True)
def update_meal(ctx, match):
    d, conn, eid = ctx["body"], ctx["conn"], ctx["eid"]
    cur = conn.execute("SELECT * FROM meals WHERE id = ? AND event_id = ?", (int(match.group(1)), eid)).fetchone()
    if not cur:
        raise ApiError(404, "Nicht gefunden")
    day, slot = (meal_day_slot(conn, eid, d, cur) if "day" in d else (cur["day"], d.get("slot", cur["slot"])))
    if slot not in MEAL_SLOTS:
        raise ApiError(400, "Ungültige Mahlzeit")
    description = text(d["description"], 300, "Gericht") if "description" in d else cur["description"]
    link = safe_link(d["link"]) if "link" in d else cur["link"]
    details = optional_text(d["details"], 2000, "Details") if "details" in d else cur["details"]
    if "cook_id" in d or "cook_group" in d:
        cook, cook_group = bringer(conn, eid, d.get("cook_id"), d.get("cook_group"))
    else:
        cook, cook_group = cur["cook_id"], cur["cook_group"]
    if "recipe_id" in d:
        rid = own_id(conn, "recipes", eid, d["recipe_id"], "Rezept", required=False)
        conn.execute("UPDATE meals SET recipe_id = ? WHERE id = ?", (rid, cur["id"]))
    conn.execute("UPDATE meals SET day = ?, slot = ?, description = ?, details = ?, link = ?, cook_id = ?, "
                 "cook_group = ? WHERE id = ?",
                 (day, slot, description, details, link, cook, cook_group, cur["id"]))
    conn.commit()
    return meals_list(conn, eid)


@route("DELETE", r"/api/meals/(\d+)", write=True)
def delete_meal(ctx, match):
    ctx["conn"].execute("DELETE FROM meals WHERE id = ? AND event_id = ?", (int(match.group(1)), ctx["eid"]))
    ctx["conn"].commit()
    return meals_list(ctx["conn"], ctx["eid"])


@route("POST", r"/api/meals/(\d+)/items", write=True)
def add_meal_item(ctx, match):
    """Artikel für eine Mahlzeit. Er steht zugleich in der großen Einkaufsliste (mit Herkunft)."""
    d, conn, eid = ctx["body"], ctx["conn"], ctx["eid"]
    mid = own_id(conn, "meals", eid, match.group(1), "Mahlzeit")
    name, amount, unit = catalog_item(d, "Artikel")
    conn.execute("INSERT INTO shopping_items (event_id, name, amount, unit, note, meal_id) VALUES (?, ?, ?, ?, ?, ?)",
                 (eid, name, amount, unit, str(d.get("note", "")).strip()[:150], mid))
    conn.commit()
    return meals_list(conn, eid)


# ---------- Rezepte ----------
@route("GET", r"/api/recipes")
def get_recipes(ctx, _):
    return recipes_list(ctx["conn"], ctx["eid"])


def save_recipe(ctx, rid=None):
    d, conn, eid = ctx["body"], ctx["conn"], ctx["eid"]
    raw = d.get("items") or []
    if not isinstance(raw, list) or len(raw) > 100 or not all(isinstance(i, dict) for i in raw):
        raise ApiError(400, "Ungültige Zutatenliste")
    # Bereits gespeicherte Zutaten bleiben unverändert erlaubt, auch wenn sie nach dem Katalog nicht mehr passen
    old = conn.execute("SELECT name, unit FROM recipe_items WHERE recipe_id = ?", (rid,)).fetchall() if rid else []
    keep = {(o["name"].casefold(), o["unit"].casefold()) for o in old}
    items = []
    for i in raw:
        name, amount, unit = catalog_item(i, "Zutat", keep)
        items.append((amount, unit, name, str(i.get("note") or "").strip()[:150]))
    values = (text(d.get("name"), 150, "Name"), number(d.get("persons"), "Personen", 0.1, 1000),
              safe_link(d.get("link")), optional_text(d.get("details"), 2000, "Beschreibung"))
    try:
        if rid is None:
            rid = conn.execute("INSERT INTO recipes (name, persons, link, details, event_id) VALUES (?, ?, ?, ?, ?)",
                               values + (eid,)).lastrowid
        else:
            conn.execute("UPDATE recipes SET name = ?, persons = ?, link = ?, details = ? WHERE id = ?",
                         values + (rid,))
    except sqlite3.IntegrityError:
        raise ApiError(400, "Dieses Rezept gibt es schon.")
    conn.execute("DELETE FROM recipe_items WHERE recipe_id = ?", (rid,))
    conn.executemany("INSERT INTO recipe_items (recipe_id, amount, unit, name, note) VALUES (?, ?, ?, ?, ?)",
                     [(rid,) + i for i in items])
    conn.commit()
    return recipes_list(conn, eid)


@route("POST", r"/api/recipes", write=True)
def add_recipe(ctx, _):
    return save_recipe(ctx)


@route("PUT", r"/api/recipes/(\d+)", write=True)
def update_recipe(ctx, match):
    return save_recipe(ctx, own_id(ctx["conn"], "recipes", ctx["eid"], match.group(1), "Rezept"))


@route("DELETE", r"/api/recipes/(\d+)", write=True)
def delete_recipe(ctx, match):
    conn, eid = ctx["conn"], ctx["eid"]
    rid = own_id(conn, "recipes", eid, match.group(1), "Rezept")
    conn.execute("DELETE FROM recipes WHERE id = ?", (rid,))
    conn.commit()
    return recipes_list(conn, eid)


# ---------- Wünsche & Packliste (Listen sind einstellbar) ----------
@route("GET", r"/api/wish-lists")
def wish_lists(ctx, _):
    return rows(ctx["conn"], "SELECT id, name, position FROM wish_lists WHERE event_id = ? ORDER BY position, id",
                (ctx["eid"],))


@route("POST", r"/api/wish-lists", write=True)
def add_wish_list(ctx, _):
    conn, eid = ctx["conn"], ctx["eid"]
    pos = conn.execute("SELECT COALESCE(MAX(position), -1) + 1 FROM wish_lists WHERE event_id = ?", (eid,)).fetchone()[0]
    try:
        conn.execute("INSERT INTO wish_lists (event_id, name, position) VALUES (?, ?, ?)",
                     (eid, text(ctx["body"].get("name"), 80, "Name"), pos))
    except sqlite3.IntegrityError:
        raise ApiError(400, "Diese Liste gibt es schon.")
    conn.commit()
    return wish_lists(ctx, None)


@route("PATCH", r"/api/wish-lists/(\d+)", write=True)
def rename_wish_list(ctx, match):
    conn, eid = ctx["conn"], ctx["eid"]
    lid = own_id(conn, "wish_lists", eid, match.group(1), "Liste")
    try:
        conn.execute("UPDATE wish_lists SET name = ? WHERE id = ?", (text(ctx["body"].get("name"), 80, "Name"), lid))
    except sqlite3.IntegrityError:
        raise ApiError(400, "Diese Liste gibt es schon.")
    conn.commit()
    return wish_lists(ctx, None)


@route("DELETE", r"/api/wish-lists/(\d+)", write=True)
def delete_wish_list(ctx, match):
    conn, eid = ctx["conn"], ctx["eid"]
    lid = own_id(conn, "wish_lists", eid, match.group(1), "Liste")
    conn.execute("DELETE FROM wish_lists WHERE id = ? AND event_id = ?", (lid, eid))  # Einträge gehen mit
    conn.commit()
    return wish_lists(ctx, None)


WISHES_SQL = ("SELECT w.id, w.list_id, l.name AS list_name, w.kind, w.text, w.done, w.participant_id, "
              "w.group_name, pa.group_name AS participant_group, pa.name AS participant_name "
              "FROM wishes w JOIN wish_lists l ON l.id = w.list_id "
              "LEFT JOIN participants pa ON pa.id = w.participant_id "
              "WHERE w.event_id = ? ORDER BY l.position, l.id, w.id")


def wish_kind(participant_id, group_name=""):
    """Art eines Eintrags: mit Person oder Gruppe steht er auf der Packliste, ohne beides ist er ein Wunsch."""
    return "bring" if (participant_id or group_name) else "wish"


def bringer(conn, eid, person_value, group_value):
    """Wer bringt es mit (oder kocht): entweder eine Person oder eine Gruppe, nie beides.
    Die Gruppe wird als Name gespeichert, so wie sie bei den Teilnehmern steht."""
    group = str(group_value or "").strip()[:80]
    if group:
        return None, group
    return participant_or_none(conn, eid, person_value), ""


@route("GET", r"/api/wishes")
def wishes(ctx, _):
    return rows(ctx["conn"], WISHES_SQL, (ctx["eid"],))


@route("POST", r"/api/wishes", write=True)
def add_wish(ctx, _):
    d, conn, eid = ctx["body"], ctx["conn"], ctx["eid"]
    lid = own_id(conn, "wish_lists", eid, d.get("list_id"), "Liste")
    pid, grp = bringer(conn, eid, d.get("participant_id"), d.get("group_name"))
    conn.execute("INSERT INTO wishes (event_id, list_id, kind, text, participant_id, group_name) VALUES (?, ?, ?, ?, ?, ?)",
                 (eid, lid, wish_kind(pid, grp), text(d.get("text"), 200, "Text"), pid, grp))
    conn.commit()
    return wishes(ctx, None)


@route("PATCH", r"/api/wishes/(\d+)", write=True)
def update_wish(ctx, match):
    """Teilweise Änderung. Ohne Person wird der Eintrag automatisch ein Wunsch, mit Person eine Packliste."""
    d, conn, eid = ctx["body"], ctx["conn"], ctx["eid"]
    cur = conn.execute("SELECT * FROM wishes WHERE id = ? AND event_id = ?", (int(match.group(1)), eid)).fetchone()
    if not cur:
        raise ApiError(404, "Nicht gefunden")
    wtext = text(d["text"], 200, "Text") if "text" in d else cur["text"]
    lid = own_id(conn, "wish_lists", eid, d["list_id"], "Liste") if "list_id" in d else cur["list_id"]
    if "participant_id" in d or "group_name" in d:
        who, grp = bringer(conn, eid, d.get("participant_id"), d.get("group_name"))
    else:
        who, grp = cur["participant_id"], cur["group_name"]
    kind = wish_kind(who, grp)
    if kind == "wish":
        done = 0
    else:
        done = (1 if d.get("done") else 0) if "done" in d else cur["done"]
    conn.execute("UPDATE wishes SET kind = ?, text = ?, list_id = ?, participant_id = ?, group_name = ?, done = ? WHERE id = ?",
                 (kind, wtext, lid, who, grp, done, cur["id"]))
    conn.commit()
    return wishes(ctx, None)


@route("DELETE", r"/api/wishes/(\d+)", write=True)
def delete_wish(ctx, match):
    ctx["conn"].execute("DELETE FROM wishes WHERE id = ? AND event_id = ?", (int(match.group(1)), ctx["eid"]))
    ctx["conn"].commit()
    return wishes(ctx, None)


# ---------- Anwesenheit (je Teilnehmer und Tag) ----------
@route("GET", r"/api/presence")
def presence_route(ctx, _):
    return rows(ctx["conn"], "SELECT participant_id, day, time_from, time_to FROM presence WHERE event_id = ? ORDER BY day",
                (ctx["eid"],))


@route("PUT", r"/api/presence", write=True)
def set_presence(ctx, _):
    d, conn, eid = ctx["body"], ctx["conn"], ctx["eid"]
    pid = participant_or_none(conn, eid, d.get("participant_id"))
    if pid is None:
        raise ApiError(400, "Bitte einen Teilnehmer angeben")
    day = valid_date(text(d.get("day"), 10, "Tag"), "Tag")
    check_in_event(conn, eid, day, "Tag")
    if d.get("present"):
        conn.execute("INSERT OR IGNORE INTO presence (event_id, participant_id, day) VALUES (?, ?, ?)", (eid, pid, day))
    else:
        conn.execute("DELETE FROM presence WHERE event_id = ? AND participant_id = ? AND day = ?", (eid, pid, day))
    if d.get("present") and "time_from" in d:
        times = [str(d.get(k) or "") for k in ("time_from", "time_to")]
        if any(t and not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", t) for t in times):
            raise ApiError(400, "Bitte Uhrzeiten als HH:MM angeben")
        conn.execute("UPDATE presence SET time_from = ?, time_to = ? WHERE participant_id = ? AND day = ?",
                     (*times, pid, day))
    conn.commit()
    return presence_route(ctx, None)


# ---------- Zimmer und Fahrten ----------
def with_members(conn, eid, table, members, key, order):
    out = rows(conn, f"SELECT * FROM {table} WHERE event_id = ? ORDER BY {order}", (eid,))
    for item in out:
        item["members"] = rows(conn, f"SELECT participant_id, persons FROM {members} WHERE {key} = ?", (item["id"],))
    return out


def rooms_list(conn, eid):
    return with_members(conn, eid, "rooms", "room_members", "room_id", "name, id")


def rides_list(conn, eid):
    return with_members(conn, eid, "rides", "ride_members", "ride_id", "direction, time, id")


def check_places(conn, eid):
    """Niemand ist öfter verplant, als er Personen hat. Autos dürfen nicht überbucht werden, Zimmer schon."""
    rides = rides_list(conn, eid)
    for p in participants_list(conn, eid):
        def used(items):
            return sum(m["persons"] for i in items for m in i["members"] if m["participant_id"] == p["id"])
        limit = places(p["factor"])
        if used(rooms_list(conn, eid)) > limit:
            raise ApiError(400, f"{p['name']}: mehr Betten als Personen ({limit})")
        for way in ("hin", "rueck"):
            same = [r for r in rides if r["direction"] == way]
            drives = any(r["driver_id"] == p["id"] for r in same)
            if used(same) > (max(limit - 1, 0) if drives else limit):
                raise ApiError(400, f"{p['name']}: auf dieser Strecke schon verplant")
    for r in rides:
        if sum(m["persons"] for m in r["members"]) > r["seats"]:
            raise ApiError(400, "Nicht genug freie Plätze in diesem Auto")


def save_checked(ctx, listing):
    try:
        check_places(ctx["conn"], ctx["eid"])
    except ApiError:
        ctx["conn"].rollback()
        raise
    ctx["conn"].commit()
    return listing(ctx["conn"], ctx["eid"])


def room_fields(ctx):
    d = ctx["body"]
    return {"name": text(d.get("name"), 80, "Name"), "beds": int(number(d.get("beds"), "Betten", 1, 99))}


def ride_fields(ctx):
    d = ctx["body"]
    driver = participant_or_none(ctx["conn"], ctx["eid"], d.get("driver_id"))
    if driver is None:
        raise ApiError(400, "Bitte einen Fahrer angeben")
    if d.get("direction") not in ("hin", "rueck") or d.get("split", "riders") not in ("riders", "all"):
        raise ApiError(400, "Ungültige Richtung oder Verteilung")
    cost = {}
    if "amount" in d:
        amount = number(str(d.get("amount") or 0).replace(",", "."), "Betrag", 0, 100000)
        cost["amount_cents"] = round(amount * 100)
    if "split" in d:
        cost["split"] = d["split"]
    return {**cost, "driver_id": driver, "direction": d["direction"],
            "origin": str(d.get("origin", "")).strip()[:120], "time": str(d.get("time", "")).strip()[:40],
            "seats": int(number(d.get("seats"), "Freie Plätze", 0, 60))}


def register(table, members, key, what, listing, fields):
    def read(ctx, _):
        return listing(ctx["conn"], ctx["eid"])

    def save(ctx, match):
        conn, eid, values = ctx["conn"], ctx["eid"], fields(ctx)
        if match.groups():
            item = own_id(conn, table, eid, match.group(1), what)
            conn.execute(f"UPDATE {table} SET {', '.join(k + ' = ?' for k in values)} WHERE id = ?",
                         (*values.values(), item))
            if table == "rides":
                conn.execute("DELETE FROM ride_members WHERE ride_id = ? AND participant_id = ?",
                             (item, values["driver_id"]))
        else:
            conn.execute(f"INSERT INTO {table} (event_id, {', '.join(values)}) VALUES (?{', ?' * len(values)})",
                         (eid, *values.values()))
        return save_checked(ctx, listing)

    def delete(ctx, match):
        item = own_id(ctx["conn"], table, ctx["eid"], match.group(1), what)
        ctx["conn"].execute(f"DELETE FROM {table} WHERE id = ?", (item,))
        ctx["conn"].commit()
        return read(ctx, None)

    def assign(ctx, match):
        conn, eid, d = ctx["conn"], ctx["eid"], ctx["body"]
        item = own_id(conn, table, eid, match.group(1), what)
        pid = participant_or_none(conn, eid, d.get("participant_id"))
        if pid is None:
            raise ApiError(400, "Bitte einen Teilnehmer angeben")
        if table == "rides" and conn.execute("SELECT 1 FROM rides WHERE id = ? AND driver_id = ?", (item, pid)).fetchone():
            raise ApiError(400, "Der Fahrer sitzt schon im Auto")
        persons = int(number(d.get("persons"), "Personen", 0, 60))
        conn.execute(f"DELETE FROM {members} WHERE {key} = ? AND participant_id = ?", (item, pid))
        if persons:
            conn.execute(f"INSERT INTO {members} (event_id, {key}, participant_id, persons) VALUES (?, ?, ?, ?)",
                         (eid, item, pid, persons))
        return save_checked(ctx, listing)

    base = f"/api/{table}"
    route("GET", base)(read)
    route("POST", base, write=True)(save)
    route("PUT", base + r"/(\d+)", write=True)(save)
    route("DELETE", base + r"/(\d+)", write=True)(delete)
    route("PUT", base + r"/(\d+)/members", write=True)(assign)


register("rooms", "room_members", "room_id", "Zimmer", rooms_list, room_fields)
register("rides", "ride_members", "ride_id", "Fahrt", rides_list, ride_fields)


# ---------- HTTP ----------
class Handler(BaseHTTPRequestHandler):
    server_version = "DerPlan/4.0"
    timeout = 30  # Sekunden ohne Daten, dann wird die Verbindung geschlossen
    conn = None

    def log_message(self, fmt, *args):
        if "/api/revision" in getattr(self, "path", ""):  # ohne path: Timeout vor der Anfragezeile  # alle 3 Sekunden, würde das Log füllen
            return
        line = re.sub(r"([?&]t=|/)[A-Za-z0-9_-]{20,}", r"\1***", fmt % args)  # Zugangscode nicht loggen
        sys.stderr.write("%s - %s\n" % (self.address_string(), line))

    def send_json(self, status, payload):
        data = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def send_static(self, rel):
        path = (STATIC / rel).resolve()
        if (STATIC not in path.parents) or not path.is_file():
            self.send_error(404)
            return
        data = path.read_bytes()
        ctype = mimetypes.guess_type(str(path))[0] or "application/octet-stream"
        charset = "; charset=utf-8" if ctype.startswith("text/") or ctype.endswith("javascript") else ""
        self.send_response(200)
        self.send_header("Content-Type", ctype + charset)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def read_body(self, limit):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = -1
        if length < 0:  # read(-1) würde ohne Grenze lesen
            raise ApiError(400, "Ungültige Längenangabe")
        if length > limit:
            raise ApiError(413, "Anfrage zu groß")
        raw = self.rfile.read(length) if length else b""
        try:
            body = json.loads(raw or b"{}")
        except json.JSONDecodeError:
            raise ApiError(400, "Ungültiges JSON")
        if not isinstance(body, dict):
            raise ApiError(400, "Ungültiges JSON")
        return body

    def dispatch(self, method):
        url = urlparse(self.path)
        if method == "GET" and not url.path.startswith("/api/"):
            page = url.path in ("/", "") or re.fullmatch(r"/[A-Za-z0-9_-]{20,}", url.path)
            return self.send_static("index.html" if page else url.path.lstrip("/"))
        for m, pattern, fn, auth, write, limit, secret in ROUTES:
            match = pattern.match(url.path)
            if not match or m != method:
                continue
            try:
                ctx = {"conn": self.conn, "eid": None, "role": None, "body": {}}
                if method in ("POST", "PUT", "PATCH"):
                    ctx["body"] = self.read_body(limit)
                if secret:
                    check_secret(ctx["body"], client_address(self))
                with LOCK:
                    try:
                        if auth:
                            header = self.headers.get("Authorization", "")
                            info = resolve(self.conn, header[7:] if header.startswith("Bearer ") else "")
                            if not info:
                                raise ApiError(401, "Zugang ungültig. Bitte den Link aus deiner E-Mail verwenden.")
                            if write and info["role"] != "write":
                                raise ApiError(403, "Diese Veranstaltung ist nur zum Lesen freigegeben.")
                            ctx.update(eid=info["event_id"], role=info["role"])
                            touch_event(self.conn, info["event_id"])
                        result = fn(ctx, match)
                        if write and "eid" in ctx:
                            REVISIONS[ctx["eid"]] = REVISIONS.get(ctx["eid"], 0) + 1
                    except Exception:
                        self.conn.rollback()  # noch unter der Sperre, sonst träfe es fremde Änderungen
                        raise
                if "after" in ctx:
                    ctx["after"]()  # langsame Arbeit (Mailversand) ohne Sperre
                return self.send_json(200, result)
            except ApiError as e:
                return self.send_json(e.status, {"error": e.message})
            except Exception as e:  # unerwartet: Details nur ins Log
                sys.stderr.write(f"Fehler bei {method} {url.path}: {e!r}\n")
                return self.send_json(500, {"error": "Interner Fehler"})
        self.send_json(404, {"error": "Nicht gefunden"})

    def do_GET(self):
        self.dispatch("GET")

    def do_POST(self):
        self.dispatch("POST")

    def do_PUT(self):
        self.dispatch("PUT")

    def do_PATCH(self):
        self.dispatch("PATCH")

    def do_DELETE(self):
        self.dispatch("DELETE")


PURGE_EVERY = 6 * 3600  # Sekunden


def export_mail_before_delete(conn, ev):
    """Sendet den JSON-Export an die hinterlegte Adresse. Wirft MailError, wenn der Versand fehlschlägt."""
    with LOCK:
        data = transfer.export_event(conn, ev["id"])
    payload = json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8")
    slug = re.sub(r"[^A-Za-z0-9]+", "-", ev["name"]).strip("-") or "veranstaltung"
    filename = f"der-plan-{slug}-{datetime.date.today().isoformat()}.json"
    body = (f"Hallo,\n\ndie Veranstaltung „{ev['name']}“ wurde ein Jahr lang nicht aufgerufen "
            "und wird deshalb jetzt automatisch gelöscht.\n\n"
            "Im Anhang findest du einen Export aller Angaben (JSON). Auf der Startseite von DER PLAN "
            f"({public_url()}) lässt sich daraus über „Aus Exportdatei importieren“ eine neue Veranstaltung anlegen.\n\n"
            "DER PLAN")
    mail.send(ev["contact_email"], f"DER PLAN: „{ev['name']}“ wird gelöscht (Export im Anhang)", body,
              attachments=[(filename, payload, "application/json")])


def purge_once(conn):
    """Löscht Veranstaltungen, die ein Jahr lang nicht aufgerufen wurden. Die Sperre gilt nur für die
    Datenbankzugriffe, nicht für den Mailversand."""
    n = retention.purge_expired(conn, notify=lambda ev: export_mail_before_delete(conn, ev), lock=LOCK)
    if n:
        print(f"{n} abgelaufene Veranstaltung(en) automatisch gelöscht.", flush=True)


def purge_forever(conn):
    while True:
        time.sleep(PURGE_EVERY)
        try:
            purge_once(conn)
        except Exception as e:  # der Thread darf nicht sterben
            print(f"Automatische Löschung fehlgeschlagen: {e}", flush=True)


def main():
    conn = connect()
    purge_once(conn)
    threading.Thread(target=purge_forever, args=(conn,), daemon=True).start()
    if not conn.execute("SELECT 1 FROM events LIMIT 1").fetchone():
        print("Noch keine Veranstaltung. Anlegen über die Startseite (Geheimwort nötig) oder Import einer Exportdatei.", flush=True)
    if not os.environ.get("CREATE_SECRET"):
        print("Hinweis: CREATE_SECRET ist nicht gesetzt. Neue Veranstaltungen sind deaktiviert.", flush=True)
    if not mail.configured():
        print("Hinweis: Kein E-Mail-Versand konfiguriert (SMTP_HOST). Neue Veranstaltungen sind deaktiviert.", flush=True)
    Handler.conn = conn
    port = int(os.environ.get("PORT", "8080"))
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)  # erst binden, dann melden
    print(f"DER PLAN läuft auf Port {port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
