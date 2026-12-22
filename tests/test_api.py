"""API-Test mit temporärer Datenbank. Startet den Server in einem Thread (zufälliger Port).

Es werden keine Beispieldaten angelegt; jeder Test erzeugt seine Daten selbst.
Ausführen: python3 tests/test_api.py
"""
import time
import http.client
import json
import os
import re
import socket
from pathlib import Path
import sys
import tempfile
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, ROOT)

os.environ["DB_PATH"] = os.path.join(tempfile.mkdtemp(), "test.db")
os.environ["CREATE_SECRET"] = "geheim"
os.environ["MAIL_MODE"] = "log"

from app import mail, main, supermarkt  # noqa: E402
from app.db import connect, create_event, new_token  # noqa: E402

# Fester Katalog für die Tests: Erweiterungen der echten supermarkt.json dürfen sie nicht beeinflussen
supermarkt.PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "supermarkt_test.json")

SENT = []
MAILS = []


def fake_send(to, subject, body, attachments=None):  # Mails abfangen statt senden
    SENT.append(body)
    MAILS.append({"to": to, "subject": subject, "body": body, "attachments": attachments or []})


mail.send = fake_send
LOG_MESSAGE = main.Handler.log_message
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
main.Handler.log_message = lambda *a: None

conn = connect()
EID = create_event(conn, "Test-Veranstaltung", "2026-12-29", "2027-01-03")
for name, group in [("Anna", "Anna & Ben"), ("Ben", "Anna & Ben"), ("Carla", ""), ("David", "")]:
    conn.execute("INSERT INTO participants (event_id, name, group_name) VALUES (?, ?, ?)", (EID, name, group))
conn.commit()
W = new_token(conn, EID, "write")
R = new_token(conn, EID, "read")
main.Handler.conn = conn
server = ThreadingHTTPServer(("127.0.0.1", 0), main.Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{server.server_address[1]}"


def call(method, path, token=None, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + "/api" + path, data=data, method=method,
                                 headers={"Content-Type": "application/json"})
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def ok(method, path, token, body=None):
    status, data = call(method, path, token, body)
    assert status == 200, (method, path, status, data)
    return data


def person(name):
    return next(p for p in ok("GET", "/participants", W) if p["name"] == name)


def test_access():
    assert call("GET", "/event", "falsch")[0] == 401
    ev = ok("GET", "/event", W)
    assert ev["role"] == "write" and ev["date_from"] == "2026-12-29"
    assert ok("GET", "/event", R)["role"] == "read"
    assert call("POST", "/participants", R, {"name": "Test"})[0] == 403
    assert ev["app_version"] and ok("GET", "/event", R)["app_version"] == ev["app_version"]


def test_version_is_public():
    # Ohne Token erreichbar und liefert nur die Version, sonst nichts
    status, data = call("GET", "/version")
    assert status == 200 and list(data) == ["app_version"]
    assert data["app_version"] == ok("GET", "/event", W)["app_version"]


def test_no_seed_data():
    assert ok("GET", "/costs", W)["categories"] == []
    assert ok("GET", "/shopping", W) == []
    assert ok("GET", "/meals", W) == []
    assert [l["name"] for l in ok("GET", "/wish-lists", W)] == ["Mitbringsel", "Spiele"]
    # Keine Beispieldaten im Code: kein Seed-Modul und keine Beispiel-Datei
    root = Path(__file__).resolve().parent.parent
    assert not (root / "app" / "seed.py").exists() and not (root / "seed").exists()


def test_costs_modes_and_balance():
    ok("POST", "/costs/categories", W, {"name": "Bier"})
    cat = next(c for c in ok("GET", "/costs", W)["categories"] if c["name"] == "Bier")
    ids = [p["id"] for p in ok("GET", "/participants", W)]
    s = ok("PUT", f"/costs/categories/{cat['id']}", W, {"participant_ids": ids, "presence_mode": "presence_days"})
    assert sum(b["balance_cents"] for b in s["balances"]) == 0
    assert call("PUT", f"/costs/categories/{cat['id']}", W, {"presence_mode": "expense_day"})[0] == 400
    s = ok("POST", "/costs/expenses", W, {"description": "Eis", "amount": "12,50", "category_id": cat["id"],
                                         "payer_id": ids[0], "incurred_on": "2026-12-30"})
    assert sum(b["balance_cents"] for b in s["balances"]) == 0
    assert any(e["amount_cents"] == 1250 for e in s["expenses"])


def test_costs_presence_days_weighting():
    cat = next(c for c in ok("GET", "/costs", W)["categories"] if c["name"] == "Bier")
    anna, david = person("Anna"), person("David")
    for day in ["2026-12-29", "2026-12-30", "2026-12-31"]:
        ok("PUT", "/presence", W, {"participant_id": anna["id"], "day": day, "present": True})
    ok("PUT", "/presence", W, {"participant_id": david["id"], "day": "2026-12-29", "present": True})
    ok("POST", "/costs/expenses", W, {"description": "Test", "amount": "10", "category_id": cat["id"],
                                     "payer_id": david["id"], "incurred_on": "2026-12-30"})
    s = ok("GET", "/costs", W)
    assert sum(b["balance_cents"] for b in s["balances"]) == 0
    # Anna war 3 Tage da (Gewicht 3), David 1 Tag: Anna zahlt 3/4 von 10 €
    bal = {b["name"]: b["balance_cents"] for b in s["balances"]}
    assert bal["Anna"] < 0 and bal["David"] > 0


def test_category_delete_rules():
    ok("POST", "/costs/categories", W, {"name": "Lösch"})
    cat = next(c for c in ok("GET", "/costs", W)["categories"] if c["name"] == "Lösch")
    ok("DELETE", f"/costs/categories/{cat['id']}", W)
    assert not any(c["name"] == "Lösch" for c in ok("GET", "/costs", W)["categories"])


def test_presence_click():
    anna = person("Anna")
    ok("PUT", "/presence", W, {"participant_id": anna["id"], "day": "2027-01-01", "present": True})
    assert "2027-01-01" in [r["day"] for r in ok("GET", "/presence", W) if r["participant_id"] == anna["id"]]
    ok("PUT", "/presence", W, {"participant_id": anna["id"], "day": "2027-01-01", "present": False})
    assert "2027-01-01" not in [r["day"] for r in ok("GET", "/presence", W) if r["participant_id"] == anna["id"]]
    assert call("PUT", "/presence", W, {"participant_id": anna["id"], "day": "2030-01-01", "present": True})[0] == 400


def test_meals_and_shopping_origin():
    ok("POST", "/meals", W, {"day": "2026-12-31", "slot": "abends", "description": "Raclette",
                             "link": "https://example.org/r", "cook_id": ""})
    meal = next(m for m in ok("GET", "/meals", W) if m["description"] == "Raclette")
    assert "recipe" not in meal
    ok("POST", f"/meals/{meal['id']}/items", W, {"name": "Reibekäse", "note": "500 g"})
    item = next(m for m in ok("GET", "/meals", W) if m["id"] == meal["id"])["items"][0]
    entry = next(s for s in ok("GET", "/shopping", W) if s["id"] == item["id"])
    assert entry["meal_description"] == "Raclette" and entry["meal_slot"] == "abends"
    ok("PATCH", f"/shopping/{item['id']}", W, {"checked": True})
    assert next(m for m in ok("GET", "/meals", W) if m["id"] == meal["id"])["items"][0]["checked"] == 1
    assert call("PATCH", f"/meals/{meal['id']}", W, {"day": "2030-01-01"})[0] == 400


def test_meal_details():
    ok("POST", "/meals", W, {"day": "2026-12-30", "slot": "mittags", "description": "Suppe",
                             "details": "  Rezept von Oma\nmit Brot  ", "cook_id": ""})
    meal = next(m for m in ok("GET", "/meals", W) if m["description"] == "Suppe")
    assert meal["details"] == "Rezept von Oma\nmit Brot"
    assert any(m["details"] == "Rezept von Oma\nmit Brot" for m in ok("GET", "/export", W)["meals"])
    ok("PATCH", f"/meals/{meal['id']}", W, {"slot": "abends"})  # ohne Feld bleibt der Text erhalten
    assert next(m for m in ok("GET", "/meals", W) if m["id"] == meal["id"])["details"] == "Rezept von Oma\nmit Brot"
    ok("PATCH", f"/meals/{meal['id']}", W, {"details": ""})
    assert next(m for m in ok("GET", "/meals", W) if m["id"] == meal["id"])["details"] == ""
    assert call("PATCH", f"/meals/{meal['id']}", W, {"details": "x" * 2001})[0] == 400
    assert call("PATCH", f"/meals/{meal['id']}", R, {"details": "x"})[0] == 403
    ok("DELETE", f"/meals/{meal['id']}", W)


def test_old_export_without_details_still_imports():
    data = ok("GET", "/export", W)
    for m in data["meals"]:
        m.pop("details", None)
    data["version"] = 5
    ok("POST", "/event/import", W, {"data": data})
    assert all(m["link"] == "" and (m["details"] == "" or m["details"].startswith("http")) for m in ok("GET", "/meals", W))


def test_wish_kind_follows_person():
    """Ohne Person ist es ein Wunsch, mit Person steht es auf der Packliste. Eine Art-Angabe wird ignoriert."""
    spiele = next(l for l in ok("GET", "/wish-lists", W) if l["name"] == "Spiele")
    anna = person("Anna")
    ok("POST", "/wishes", W, {"list_id": spiele["id"], "text": "Skyjo", "participant_id": anna["id"]})
    ok("POST", "/wishes", W, {"list_id": spiele["id"], "text": "Uno", "participant_id": "", "kind": "bring"})
    by_text = lambda t: next(w for w in ok("GET", "/wishes", W) if w["text"] == t)
    skyjo, uno = by_text("Skyjo"), by_text("Uno")
    assert skyjo["kind"] == "bring" and skyjo["participant_name"] == "Anna"
    assert uno["kind"] == "wish" and uno["participant_id"] is None
    # Wünsche haben keinen Haken
    ok("PATCH", f"/wishes/{uno['id']}", W, {"done": True})
    assert by_text("Uno")["done"] == 0
    # Wunsch erfüllen = Person eintragen
    ok("PATCH", f"/wishes/{uno['id']}", W, {"participant_id": str(anna["id"])})
    assert by_text("Uno")["kind"] == "bring"
    # Abhaken in der Packliste
    ok("PATCH", f"/wishes/{skyjo['id']}", W, {"done": True})
    assert by_text("Skyjo")["done"] == 1
    # Zurück zum Wunsch: Person entfernen, Haken fällt weg
    ok("PATCH", f"/wishes/{uno['id']}", W, {"participant_id": ""})
    assert by_text("Uno")["kind"] == "wish" and by_text("Uno")["done"] == 0
    # Bearbeiten ohne Liste und Art ändert nur den Text, die Liste bleibt
    ok("PATCH", f"/wishes/{uno['id']}", W, {"text": "Uno Flip"})
    assert by_text("Uno Flip")["list_id"] == spiele["id"] and by_text("Uno Flip")["kind"] == "wish"


def test_list_management_in_wishes_tab():
    new = ok("POST", "/wish-lists", W, {"name": "Deko"})
    deko = next(l for l in ok("GET", "/wish-lists", W) if l["name"] == "Deko")
    ok("POST", "/wishes", W, {"list_id": deko["id"], "kind": "bring", "text": "Lichterkette"})
    ok("PATCH", f"/wish-lists/{deko['id']}", W, {"name": "Dekoration"})
    assert any(l["name"] == "Dekoration" for l in ok("GET", "/wish-lists", W))
    ok("DELETE", f"/wish-lists/{deko['id']}", W)
    assert not any(l["name"] == "Dekoration" for l in ok("GET", "/wish-lists", W))
    assert not any(w["text"] == "Lichterkette" for w in ok("GET", "/wishes", W))  # Einträge gehen mit


def test_factor_recipe_quantities_and_checks():
    conn = connect(os.environ["DB_PATH"])
    eid = create_event(conn, "Rezepte", "2026-07-01", "2026-07-02")
    w = new_token(conn, eid, "write")
    ok("POST", "/participants", w, {"name": "Anna"})
    kid = [p for p in ok("POST", "/participants", w, {"name": "Kind", "factor": "0,5"}) if p["name"] == "Kind"][0]
    anna = [p for p in ok("GET", "/participants", w) if p["name"] == "Anna"][0]
    rid = ok("POST", "/recipes", w, {"name": "Frühstück", "persons": 3,
                                     "items": [{"amount": 300, "unit": "g", "name": "Butter"}]})[0]["id"]
    meal = ok("POST", "/meals", w, {"day": "2026-07-01", "slot": "morgens", "recipe_id": rid})[0]
    assert meal["description"] == "Frühstück" and meal["persons"] is None and meal["ingredients"][0]["quantity"] == ""
    for p in (anna, kid):
        ok("PUT", "/presence", w, {"participant_id": p["id"], "day": "2026-07-01", "present": True})
    line = ok("GET", "/shopping", w)[0]
    assert line["quantity"] == "150 g"
    assert ok("PUT", "/shopping/ingredient", w, {"key": line["key"], "checked": True})[0]["checked"]
    ok("POST", "/meals", w, {"day": "2026-07-01", "slot": "abends", "recipe_id": rid})
    line = ok("GET", "/shopping", w)[0]
    assert line["quantity"] == "300 g" and not line["checked"]


def test_participant_edit_with_group():
    ok("POST", "/participants", W, {"name": "Testperson", "group_name": ""})
    p = person("Testperson")
    people = ok("PATCH", f"/participants/{p['id']}", W, {"name": "Testperson", "group_name": "Gruppe X"})
    assert next(x for x in people if x["id"] == p["id"])["group_name"] == "Gruppe X"
    ok("DELETE", f"/participants/{p['id']}", W)


def test_export_import_roundtrip_and_replace():
    original = ok("GET", "/export", W)
    text = json.dumps(original)
    assert "?t=" not in text and "@" not in text and "token" not in text.lower()
    assert original["format"] == "der-plan-export" and original["version"] == 7

    # Neue Veranstaltung aus Datei: nur mit Geheimwort und Mail
    SENT.clear()
    assert call("POST", "/import", None, {"secret": "falsch", "email": "a@b.de", "data": original})[0] == 403
    assert call("POST", "/import", None, {"secret": "geheim", "email": "a@b.de", "data": {"format": "x"}})[0] == 400
    assert call("POST", "/import", None, {"secret": "geheim", "email": "a@b.de", "data": original})[0] == 200
    new_w = re.findall(r"https?://[^\s]*/([A-Za-z0-9_-]{20,})", SENT[-1])[0]
    a = {k: v for k, v in original.items() if k != "exported_at"}
    b = {k: v for k, v in ok("GET", "/export", new_w).items() if k != "exported_at"}
    assert a == b, "Export und Re-Import unterscheiden sich"

    # Bestehende Veranstaltung ersetzen: immer möglich, ohne Mail
    ok("POST", "/meals", W, {"day": "2027-01-02", "slot": "mittags", "description": "Nur temporär", "cook_id": ""})
    assert any(m["description"] == "Nur temporär" for m in ok("GET", "/meals", W))
    status, res = call("POST", "/event/import", W, {"data": {"format": "falsch"}})
    assert status == 400 and any(m["description"] == "Nur temporär" for m in ok("GET", "/meals", W)), "Fehler darf nichts ändern"
    ok("POST", "/event/import", W, {"data": original})
    assert not any(m["description"] == "Nur temporär" for m in ok("GET", "/meals", W))
    assert json.dumps({k: v for k, v in ok("GET", "/export", W).items() if k != "exported_at"}, sort_keys=True) == \
        json.dumps(a, sort_keys=True)
    assert call("POST", "/event/import", R, {"data": original})[0] == 403


def test_expense_day_in_export_is_rejected():
    before = ok("GET", "/costs", W)["categories"]
    data = ok("GET", "/export", W)
    data["categories"][0]["presence_mode"] = "expense_day"
    assert call("POST", "/event/import", W, {"data": data})[0] == 400
    assert ok("GET", "/costs", W)["categories"] == before  # Fehler ändert nichts


def test_create_requires_secret_and_email():
    assert call("POST", "/events", None, {"secret": "x", "name": "A", "email": "a@b.de"})[0] == 403
    assert call("POST", "/events", None, {"secret": "geheim", "name": "A", "email": "kein-mail"})[0] == 400
    SENT.clear()
    status, _ = call("POST", "/events", None, {"secret": "geheim", "name": "Neu", "email": "a@b.de",
                                               "date_from": "2027-01-01", "date_to": "2027-01-02"})
    assert status == 200 and len(SENT) == 1


def test_contact_email_is_stored_only_on_request():
    def stored(name):
        return conn.execute("SELECT contact_email FROM events WHERE name = ?", (name,)).fetchone()["contact_email"]
    assert call("POST", "/events", None, {"secret": "geheim", "name": "Ohne Adresse", "email": "a@b.de"})[0] == 200
    assert call("POST", "/events", None, {"secret": "geheim", "name": "Mit Adresse", "email": "a@b.de",
                                          "keep_email": True})[0] == 200
    assert call("POST", "/events", None, {"secret": "geheim", "name": "Per Formular", "email": "a@b.de",
                                          "keep_email": "on"})[0] == 200
    assert stored("Ohne Adresse") == "" and stored("Mit Adresse") == "a@b.de" and stored("Per Formular") == "a@b.de"


def test_contact_email_can_be_changed_by_writers_only():
    info = ok("PATCH", "/event/contact", W, {"email": "x@y.de"})
    assert info["contact_email"] == "x@y.de" and info["has_contact_email"] is True
    assert call("PATCH", "/event/contact", W, {"email": "kein-mail"})[0] == 400
    assert call("PATCH", "/event/contact", R, {"email": "z@y.de"})[0] == 403
    read_info = ok("GET", "/event", R)
    assert read_info["has_contact_email"] is True and "contact_email" not in read_info  # Lesende sehen die Adresse nicht
    assert ok("PATCH", "/event/contact", W, {"email": ""})["has_contact_email"] is False


def test_delete_event_removes_access():
    SENT.clear()
    call("POST", "/events", None, {"secret": "geheim", "name": "Weg", "email": "a@b.de"})
    token = re.findall(r"https?://[^\s]*/([A-Za-z0-9_-]{20,})", SENT[-1])[0]
    assert ok("GET", "/event", token)["name"] == "Weg"
    ok("DELETE", "/event", token)
    assert call("GET", "/event", token)[0] == 401


def test_read_only_cannot_write_but_can_export():
    assert call("PUT", "/costs/categories/1", R, {"presence_mode": "none"})[0] == 403
    assert call("GET", "/export", R)[0] == 200


def test_read_link_is_single_and_rotates():
    url = ok("POST", "/event/share-link", W)["url"]
    token = re.findall(r"https?://[^\s]*/([A-Za-z0-9_-]{20,})", url)[0]
    assert ok("GET", "/event", token)["role"] == "read"
    second = re.findall(r"https?://[^\s]*/([A-Za-z0-9_-]{20,})", ok("POST", "/event/share-link", W)["url"])[0]
    assert call("GET", "/event", token)[0] == 401          # alter Lese-Link ist ungültig
    assert ok("GET", "/event", second)["role"] == "read"
    assert call("POST", "/event/share-link", second)[0] == 403  # Nur-Lesen darf keinen Link erzeugen
    assert ok("GET", "/event", W)["role"] == "write"       # Bearbeiten-Link bleibt gültig


def test_read_link_stays_visible_for_writers():
    url = ok("POST", "/event/share-link", W)["url"]
    token = re.findall(r"https?://[^\s]*/([A-Za-z0-9_-]{20,})", url)[0]
    info = ok("GET", "/event", W)
    assert info["read_url"] == url                              # dauerhaft sichtbar
    assert "read_url" not in ok("GET", "/event", token)         # Lesende bekommen ihn nicht über die API
    url2 = ok("POST", "/event/share-link", W)["url"]
    assert ok("GET", "/event", W)["read_url"] == url2 != url    # immer nur der neueste
    assert conn.execute("SELECT COUNT(*) FROM access_tokens WHERE role = 'write' AND token_plain != ''").fetchone()[0] == 0


def test_retention_rules():
    from datetime import date
    from app import retention as r
    assert r.add_years(date(2024, 2, 29), 1) == date(2025, 2, 28)             # kein Schaltjahr: 28. Februar
    assert r.delete_on("2026-03-01", "2025-01-01 10:00:00") == date(2027, 3, 1)   # ein Jahr nach dem letzten Aufruf
    assert r.delete_on("", "2026-12-01 10:00:00") == date(2027, 12, 1)         # ohne Aufruf-Datum: Anlegedatum
    assert r.last_use("2026-05-05", "2020-01-01 00:00:00") == date(2026, 5, 5)


def test_purge_removes_only_unused():
    from datetime import date, timedelta
    from app import retention
    today = date.today()
    old = create_event(conn, "Alt", "2019-12-28", "2020-01-02")
    recent = create_event(conn, "Kürzlich", "2019-12-28", "2020-01-02")  # alter Zeitraum, aber kürzlich benutzt
    fresh = create_event(conn, "Aktuell", "", "")
    conn.execute("UPDATE events SET last_access = ? WHERE id = ?", ((today - timedelta(days=400)).isoformat(), old))
    conn.execute("UPDATE events SET last_access = ? WHERE id = ?", ((today - timedelta(days=200)).isoformat(), recent))
    conn.commit()
    assert retention.purge_expired(conn) >= 1
    ids = {r["id"] for r in conn.execute("SELECT id FROM events").fetchall()}
    assert old not in ids and recent in ids and fresh in ids and EID in ids


def test_event_reports_last_access_and_delete_date():
    from datetime import date
    from app import retention
    info = ok("GET", "/event", W)
    assert info["last_access"] == date.today().isoformat()
    assert info["delete_on"] == retention.add_years(date.today(), 1).isoformat()
    assert isinstance(info["days_left"], int) and 360 <= info["days_left"] <= 366


def test_access_resets_the_clock():
    from datetime import date, timedelta
    eid = create_event(conn, "Wird benutzt", "", "")
    rtoken = new_token(conn, eid, "read")
    old = (date.today() - timedelta(days=300)).isoformat()
    conn.execute("UPDATE events SET last_access = ? WHERE id = ?", (old, eid))
    conn.commit()
    assert ok("GET", "/event", rtoken)["last_access"] == date.today().isoformat()  # auch Lesen zählt als Aufruf
    assert conn.execute("SELECT last_access FROM events WHERE id = ?", (eid,)).fetchone()["last_access"] == date.today().isoformat()


def test_extend_route_is_gone():
    assert call("POST", "/event/extend", W)[0] == 404


def test_purge_sends_export_first_and_keeps_event_if_mail_fails():
    from datetime import date, timedelta
    old_day = (date.today() - timedelta(days=400)).isoformat()
    eid = create_event(conn, "Export vor Löschung", "", "")
    conn.execute("UPDATE events SET last_access = ?, contact_email = ? WHERE id = ?", (old_day, "ersteller@example.org", eid))
    conn.commit()
    original = mail.send
    try:
        def broken(*a, **k):
            raise mail.MailError("Server weg")
        mail.send = broken
        main.purge_once(conn)
        assert conn.execute("SELECT 1 FROM events WHERE id = ?", (eid,)).fetchone()  # Mail ging nicht: nicht löschen
        mail.send = original
        MAILS.clear()
        main.purge_once(conn)
    finally:
        mail.send = original
    assert not conn.execute("SELECT 1 FROM events WHERE id = ?", (eid,)).fetchone()
    assert len(MAILS) == 1 and MAILS[0]["to"] == "ersteller@example.org"
    name, data, mimetype = MAILS[0]["attachments"][0]
    assert name.endswith(".json") and mimetype == "application/json"
    assert json.loads(data)["event"]["name"] == "Export vor Löschung"


def test_purge_without_address_deletes_without_mail():
    from datetime import date, timedelta
    eid = create_event(conn, "Ohne Mail", "", "")
    conn.execute("UPDATE events SET last_access = ? WHERE id = ?", ((date.today() - timedelta(days=400)).isoformat(), eid))
    conn.commit()
    MAILS.clear()
    main.purge_once(conn)
    assert not conn.execute("SELECT 1 FROM events WHERE id = ?", (eid,)).fetchone() and not MAILS


def test_group_is_bringer_and_cook():
    people = ok("GET", "/participants", W)
    carla = next(p for p in people if p["name"] == "Carla")
    spiele = next(l for l in ok("GET", "/wish-lists", W) if l["name"] == "Spiele")
    ok("POST", "/wishes", W, {"list_id": spiele["id"], "text": "Gruppenspiel", "participant_id": "",
                              "group_name": "Anna & Ben"})
    w = next(x for x in ok("GET", "/wishes", W) if x["text"] == "Gruppenspiel")
    assert w["kind"] == "bring" and w["group_name"] == "Anna & Ben" and w["participant_id"] is None
    assert any(x.get("group") == "Anna & Ben" for x in ok("GET", "/export", W)["wishes"])  # Export kennt die Gruppe
    ok("PATCH", f"/wishes/{w['id']}", W, {"participant_id": str(carla["id"]), "group_name": ""})
    w = next(x for x in ok("GET", "/wishes", W) if x["text"] == "Gruppenspiel")
    assert w["participant_id"] == carla["id"] and w["group_name"] == ""  # Person statt Gruppe
    ok("PATCH", f"/wishes/{w['id']}", W, {"participant_id": "", "group_name": ""})
    assert next(x for x in ok("GET", "/wishes", W) if x["text"] == "Gruppenspiel")["kind"] == "wish"
    ok("DELETE", f"/wishes/{w['id']}", W)
    ok("POST", "/meals", W, {"day": "2026-12-30", "slot": "abends", "description": "Gruppenessen",
                             "cook_id": "", "cook_group": "Anna & Ben"})
    meal = next(m for m in ok("GET", "/meals", W) if m["description"] == "Gruppenessen")
    assert meal["cook_name"] == "Anna & Ben" and meal["cook_group"] == "Anna & Ben"
    ok("PATCH", f"/meals/{meal['id']}", W, {"cook_id": str(carla["id"]), "cook_group": ""})
    meal = next(m for m in ok("GET", "/meals", W) if m["description"] == "Gruppenessen")
    assert meal["cook_name"] == "Carla" and meal["cook_group"] == ""
    ok("PATCH", f"/meals/{meal['id']}", W, {"cook_id": "", "cook_group": "Anna & Ben"})
    ok("POST", "/wishes", W, {"list_id": spiele["id"], "text": "Gruppenspiel Export", "participant_id": "",
                              "group_name": "Anna & Ben"})
    # Neue Gruppenfelder überleben Export und Import.
    snapshot = ok("GET", "/export", W)
    ok("POST", "/event/import", W, {"data": snapshot})
    meal = next(m for m in ok("GET", "/meals", W) if m["description"] == "Gruppenessen")
    assert meal["cook_group"] == "Anna & Ben"
    assert any(x["text"] == "Gruppenspiel Export" and x["group_name"] == "Anna & Ben"
               for x in ok("GET", "/wishes", W))
    ok("DELETE", f"/meals/{meal['id']}", W)

def test_rooms_and_rides():
    def new(name, factor):
        return next(p["id"] for p in ok("POST", "/participants", W, {"name": name, "factor": factor}) if p["name"] == name)

    driver, family = new("Fahrerin P2", 1), new("Familie P2", 2.5)
    room = ok("POST", "/rooms", W, {"name": "Zimmer P2", "beds": 3})[-1]["id"]
    ok("PUT", f"/rooms/{room}/members", W, {"participant_id": family, "persons": 3})
    ride = ok("POST", "/rides", W, {"driver_id": driver, "direction": "hin", "seats": 3, "amount": "35,00"})[-1]["id"]
    ok("PUT", f"/rides/{ride}/members", W, {"participant_id": family, "persons": 3})
    state = ok("GET", "/costs", W)
    bal = {b["name"]: b["balance_cents"] for b in state["balances"]}
    assert state["rides"][0]["amount_cents"] == 3500 and bal["Familie P2"] <= -2500
    ok("PUT", "/presence", W, {"participant_id": driver, "day": "2026-12-30", "present": True,
                               "time_from": "14:00", "time_to": ""})
    snapshot = ok("GET", "/export", W)
    ok("POST", "/event/import", W, {"data": snapshot})
    assert ok("GET", "/export", W)["rides"] == snapshot["rides"]
    assert ok("GET", "/export", W)["rooms"] == snapshot["rooms"]
    assert any(r["time_from"] == "14:00" for r in ok("GET", "/presence", W))


def test_meal_times_arrival_departure_shopping_and_export():
    c = connect(os.environ["DB_PATH"])
    eid = create_event(c, "Zeiten", "2027-02-01", "2027-02-03")
    t = new_token(c, eid, "write")
    for n, f in (("X", "1"), ("Y", "1"), ("Z", "0,5")):
        ok("POST", "/participants", t, {"name": n, "factor": f})
    people = {p["name"]: p["id"] for p in ok("GET", "/participants", t)}
    for n in people:
        for d in ("2027-02-01", "2027-02-02"):
            ok("PUT", "/presence", t, {"participant_id": people[n], "day": d, "present": True})
    # Y kommt am ersten Tag um 14:00, Z reist am letzten Tag um 12:30 ab (genau zur Mittagszeit)
    ok("PUT", "/presence", t, {"participant_id": people["Y"], "day": "2027-02-01", "present": True, "time_from": "14:00", "time_to": ""})
    ok("PUT", "/presence", t, {"participant_id": people["Z"], "day": "2027-02-02", "present": True, "time_from": "", "time_to": "12:30"})
    rid = ok("POST", "/recipes", t, {"name": "Brei", "persons": 1, "items": [{"amount": 100, "unit": "g", "name": "Mehl"}]})[0]["id"]
    for day, slot in (("2027-02-01", "morgens"), ("2027-02-01", "mittags"), ("2027-02-01", "kuchen"),
                      ("2027-02-01", "abends"), ("2027-02-02", "morgens"), ("2027-02-02", "mittags"),
                      ("2027-02-03", "morgens")):
        ok("POST", "/meals", t, {"day": day, "slot": slot, "recipe_id": rid})
    got = {(m["day"], m["slot"]): m["persons"] for m in ok("GET", "/meals", t)}
    assert got[("2027-02-01", "morgens")] == 1.5 and got[("2027-02-01", "mittags")] == 1.5  # Y noch nicht da
    assert got[("2027-02-01", "kuchen")] == 2.5 and got[("2027-02-01", "abends")] == 2.5  # Ankunft 14:00 isst Kuchen mit
    assert got[("2027-02-02", "morgens")] == 2.5 and got[("2027-02-02", "mittags")] == 2.0  # Abreise 12:30 isst nicht mehr mit
    assert got[("2027-02-03", "morgens")] is None  # an dem Tag ist niemand eingetragen
    line = next(x for x in ok("GET", "/shopping", t) if x["name"] == "Mehl")
    assert line["quantity"] == "1,25 kg" and line["open"], line  # 150+150+250+250+250+200 g, offener Tag am Ende

    # Standardzeiten, Prüfungen und eigene Zeiten
    info = ok("GET", "/event", t)
    assert info["meal_times"] == info["meal_times_default"] == {"morgens": "08:00", "mittags": "12:30", "kuchen": "15:30", "abends": "18:30"}
    bad = {"morgens": "10:00", "mittags": "09:00", "kuchen": "15:30", "abends": "18:30"}
    assert call("PATCH", "/event/meal-times", t, bad)[0] == 400
    assert call("PATCH", "/event/meal-times", t, {**info["meal_times"], "abends": "25:00"})[0] == 400
    assert call("PATCH", "/event/meal-times", t, {"morgens": "08:00"})[0] == 400
    r = new_token(c, eid, "read")
    assert call("PATCH", "/event/meal-times", r, info["meal_times"])[0] == 403
    mine = {"morgens": "07:00", "mittags": "12:00", "kuchen": "15:00", "abends": "18:00"}
    assert ok("PATCH", "/event/meal-times", t, mine)["meal_times"] == mine
    got = {(m["day"], m["slot"]): m["persons"] for m in ok("GET", "/meals", t)}
    assert got[("2027-02-01", "kuchen")] == 2.5 and got[("2027-02-02", "mittags")] == 2.5  # Abreise 12:30 > 12:00: isst mit
    assert ok("GET", "/event", r)["meal_times"] == mine
    snapshot = ok("GET", "/export", t)
    assert snapshot["event"]["meal_times"] == mine
    ok("PATCH", "/event/meal-times", t, {"reset": True})
    assert ok("GET", "/event", t)["meal_times"] == info["meal_times_default"]
    ok("POST", "/event/import", t, {"data": snapshot})
    assert ok("GET", "/event", t)["meal_times"] == mine
    del snapshot["event"]["meal_times"]  # ältere Exporte ohne Zeiten
    ok("POST", "/event/import", t, {"data": snapshot})
    assert ok("GET", "/event", t)["meal_times"] == info["meal_times_default"]

    # Niemand da: keine Mengen und keine Einkaufszeile
    eid2 = create_event(c, "Spaet", "2027-03-01", "2027-03-01")
    t2 = new_token(c, eid2, "write")
    w = ok("POST", "/participants", t2, {"name": "W"})[0]["id"]
    ok("PUT", "/presence", t2, {"participant_id": w, "day": "2027-03-01", "present": True, "time_from": "20:00", "time_to": ""})
    rid2 = ok("POST", "/recipes", t2, {"name": "Brei", "persons": 1, "items": [{"amount": 100, "unit": "g", "name": "Mehl"}]})[0]["id"]
    meal = ok("POST", "/meals", t2, {"day": "2027-03-01", "slot": "morgens", "recipe_id": rid2})[0]
    assert meal["persons"] == 0 and meal["ingredients"][0]["quantity"] == ""
    assert not [x for x in ok("GET", "/shopping", t2) if x["name"] == "Mehl"]


def test_copy_keeps_meal_times():
    c = connect(os.environ["DB_PATH"])
    src = create_event(c, "Vorlage", "2027-04-01", "2027-04-02")
    ts = new_token(c, src, "write")
    mine = {"morgens": "09:00", "mittags": "13:00", "kuchen": "16:00", "abends": "19:00"}
    ok("PATCH", "/event/meal-times", ts, mine)
    dst = create_event(c, "Kopie", "2027-05-01", "2027-05-02")
    from app.db import copy_structure, get_meal_times
    copy_structure(c, src, dst)
    assert get_meal_times(c, dst) == mine


def test_catalog_lookup_and_conversion():
    from app import supermarkt as sm
    assert sm.find("zwiebeln")["name"] == "Zwiebel" and sm.find(" Tomaten ")["name"] == "Tomate"
    assert sm.find("Ei")["name"] == "Eier" and sm.find("Äpfel")["name"] == "Apfel"
    assert sm.find("Eis")["name"] == "Eis"  # nicht „Eier“: nur genaue Namen und eine Plural-Endung zählen
    assert sm.find("Ei")["name"] == "Eier"  # auch wenn „Eis“ im Katalog vor „Eier“ steht
    assert sm.find("Phantasiezutat") is None and sm.find("") is None
    mehl, zwiebel, milch = sm.find("Mehl"), sm.find("Zwiebel"), sm.find("Milch")
    assert sm.convert(1, "EL", mehl) == (9.0, "g")  # 15 ml mal Dichte 0,6
    assert sm.convert(0.5, "kg", mehl) == (500.0, "g")
    assert sm.convert(1, "Tasse", milch) == (250.0, "ml")
    assert sm.convert(2, "Stück", zwiebel) == (2.0, "Stück") and sm.convert(160, "g", zwiebel) == (2.0, "Stück")
    assert sm.convert(2, "", zwiebel) == (2.0, "Stück")  # ohne Einheit zählt als Stück
    zehen = sm.convert(3, "Zehe", sm.find("Knoblauch"))
    assert abs(zehen[0] - 0.3) < 1e-9 and zehen[1] == "Stück"
    assert sm.convert(1, "Dose", sm.find("Gehackte Tomaten")) == (400.0, "g")
    assert sm.convert(1, "Stück", mehl) is None  # Mehl hat kein Stückgewicht
    assert sm.convert(1, "Quadratmeter", mehl) is None
    assert sm.unit_label("stück") == "Stück" and sm.unit_label("pck.") == "Pck." and sm.unit_label("") == ""
    assert sm.unit_label("Quadratmeter") is None
    assert sm.plain(2, "kg") == (2000.0, "g") and sm.plain(2, "Quadratmeter") == (2, "Quadratmeter")
    assert sm.category(mehl)["id"] == "backen_gewuerze" and sm.category(None)["name"] == "Nicht im Katalog"


def test_catalog_is_required_for_ingredients_and_articles():
    conn = connect(os.environ["DB_PATH"])
    eid = create_event(conn, "Katalog", "2027-06-01", "2027-06-02")
    w = new_token(conn, eid, "write")
    cat = ok("GET", "/supermarkt", w)
    mehl = next(p for p in cat["products"] if p["name"] == "Mehl")
    assert mehl["unit"] == "g" and mehl["units"] == ["g", "kg", "EL", "TL", "Tasse"]
    assert "Stück" in cat["units"] and "EL" in cat["units"] and cat["categories"][0]["sort"] <= cat["categories"][-1]["sort"]
    # Unbekannter Name, Einheit außerhalb der Liste des Produkts oder fehlende Einheit: abgelehnt
    bad = lambda item: call("POST", "/recipes", w, {"name": "A", "persons": 1, "items": [item]})
    assert bad({"name": "Phantasiezutat"})[0] == 400
    status, data = bad({"name": "Mehl", "amount": 150, "unit": "Stangen"})
    assert status == 400 and "Möglich: g, kg, EL, TL, Tasse" in data["error"]
    assert bad({"name": "Mehl", "amount": 1, "unit": "Dose"})[0] == 400  # bekannte Einheit, aber nicht für Mehl
    assert bad({"name": "Mehl", "amount": 1})[0] == 400  # mit Menge braucht es eine Einheit
    assert bad({"name": "Mehl", "amount": 1, "unit": "Pck."})[0] == 400
    # Schreibweise wird angeglichen, ohne Menge entfällt die Einheit, Notiz bleibt
    r = ok("POST", "/recipes", w, {"name": "A", "persons": 1, "items": [
        {"amount": 2, "unit": "stück", "name": "zwiebeln", "note": "fein gewürfelt"}, {"amount": 1, "unit": "KG", "name": "Mehl"},
        {"amount": 3, "unit": "", "name": "Eier"}, {"name": "Salz", "unit": "Quadratmeter"}]})[0]
    assert [(i["amount"], i["unit"], i["name"], i["note"]) for i in r["items"]] == [
        (2, "Stück", "Zwiebel", "fein gewürfelt"), (1, "kg", "Mehl", ""), (3, "Stück", "Eier", ""), (None, "", "Salz", "")]

    # Eigene Artikel: Katalog, Menge, Einheit, Notiz
    assert call("POST", "/shopping", w, {"name": "Phantasieartikel"})[0] == 400
    assert call("POST", "/shopping", w, {"name": ""})[0] == 400
    assert call("POST", "/shopping", w, {"name": "Müllbeutel", "amount": 2, "unit": "Dose"})[0] == 400
    items = ok("POST", "/shopping", w, {"name": "müllbeutel", "amount": "1,5", "unit": "pck.", "note": "große"})
    bag = next(x for x in items if x["name"] == "Müllbeutel")
    assert (bag["amount"], bag["unit"], bag["quantity"], bag["note"]) == (1.5, "Pck.", "2 Pck.", "große")
    apple = next(x for x in ok("POST", "/shopping", w, {"name": "Apfel", "amount": 6}) if x["name"] == "Apfel")
    assert (apple["unit"], apple["quantity"]) == ("Stück", "6 Stück")
    assert call("PATCH", f"/shopping/{bag['id']}", w, {"name": "Phantasieartikel"})[0] == 400
    assert call("PATCH", f"/shopping/{bag['id']}", w, {"unit": "Dose"})[0] == 400
    assert ok("PATCH", f"/shopping/{bag['id']}", w, {"checked": True})  # nur abhaken prüft nichts
    assert ok("PATCH", f"/shopping/{bag['id']}", w, {"amount": 3})

    # Bestandsschutz: Altdaten, die nach dem Katalog nicht passen, bleiben, solange sie nicht geändert werden
    conn.execute("INSERT INTO shopping_items (event_id, name, note) VALUES (?, 'Altlast-Artikel', '1 Sack')", (eid,))
    conn.execute("INSERT INTO recipe_items (recipe_id, amount, unit, name) VALUES (?, 1, 'Sack', 'Altlast-Zutat')", (r["id"],))
    conn.execute("INSERT INTO recipe_items (recipe_id, amount, unit, name) VALUES (?, 1, 'Dose', 'Mehl')", (r["id"],))
    conn.commit()
    old = next(x for x in ok("GET", "/shopping", w) if x["name"] == "Altlast-Artikel")
    assert old["category"]["id"] == "unbekannt"
    assert ok("PATCH", f"/shopping/{old['id']}", w, {"name": "Altlast-Artikel", "checked": True})
    keep = [{"amount": 1, "unit": "Sack", "name": "Altlast-Zutat"}, {"amount": 1, "unit": "Dose", "name": "Mehl"},
            {"amount": 2, "unit": "Stück", "name": "Zwiebel"}]
    assert ok("PUT", f"/recipes/{r['id']}", w, {"name": "A", "persons": 1, "items": keep})
    keep[0]["name"] = "Altlast-Zutat Premium"
    assert call("PUT", f"/recipes/{r['id']}", w, {"name": "A", "persons": 1, "items": keep})[0] == 400
    keep[0]["name"], keep[1]["unit"] = "Altlast-Zutat", "Pck."
    assert call("PUT", f"/recipes/{r['id']}", w, {"name": "A", "persons": 1, "items": keep})[0] == 400


def test_units_default_rule_and_migration_of_notes():
    from app import supermarkt as sm
    from app.db import migrate_shopping_notes
    # Ohne Liste im Katalog: Einheit des Produkts, Vielfache, Stück mit Stückgewicht, Volumen mit Dichte
    assert sm.allowed_units(sm.find("Kartoffel")) == ["g", "kg", "Stück", "ml", "l", "EL", "TL", "Tasse"]
    assert sm.allowed_units(sm.find("Mehl")) == ["g", "kg", "EL", "TL", "Tasse"]  # eigene Liste gilt
    conn = connect(os.environ["DB_PATH"])
    eid = create_event(conn, "Migration", "2027-08-01", "2027-08-02")
    for name, note in (("Mehl", "500 g"), ("Mehl", "1,5 kg"), ("Apfel", "6"), ("Mehl", "2 Kisten"), ("Müllbeutel", "große"),
                       ("Mehl", "2 Dose"), ("Altlast-Artikel", "3 kg")):
        conn.execute("INSERT INTO shopping_items (event_id, name, note) VALUES (?, ?, ?)", (eid, name, note))
    conn.commit()
    migrate_shopping_notes(conn)
    conn.commit()
    got = [tuple(r) for r in conn.execute(
        "SELECT name, amount, unit, note FROM shopping_items WHERE event_id = ? ORDER BY id", (eid,))]
    assert got == [("Mehl", 500.0, "g", ""), ("Mehl", 1.5, "kg", ""), ("Apfel", 6.0, "Stück", ""),
                   ("Mehl", None, "", "2 Kisten"), ("Müllbeutel", None, "", "große"),
                   ("Mehl", None, "", "2 Dose"), ("Altlast-Artikel", None, "", "3 kg")]


def test_note_amount_unit_survive_export_and_import():
    conn = connect(os.environ["DB_PATH"])
    eid = create_event(conn, "Export", "2027-09-01", "2027-09-02")
    w = new_token(conn, eid, "write")
    ok("POST", "/recipes", w, {"name": "R", "persons": 2, "items": [{"amount": 250, "unit": "g", "name": "Mehl", "note": "gesiebt"}]})
    ok("POST", "/shopping", w, {"name": "Apfel", "amount": 6, "unit": "Stück", "note": "rot"})
    snapshot = ok("GET", "/export", w)
    assert snapshot["recipes"][0]["items"][0]["note"] == "gesiebt"
    assert snapshot["shopping"] == [{"name": "Apfel", "amount": 6.0, "unit": "Stück", "note": "rot", "checked": False}]
    ok("POST", "/event/import", w, {"data": snapshot})
    again = ok("GET", "/export", w)
    assert again["recipes"] == snapshot["recipes"] and again["shopping"] == snapshot["shopping"]
    del snapshot["shopping"][0]["amount"], snapshot["shopping"][0]["unit"], snapshot["recipes"][0]["items"][0]["note"]
    ok("POST", "/event/import", w, {"data": snapshot})  # ältere Exporte ohne diese Felder
    assert ok("GET", "/shopping", w)[0]["amount"] is None


def test_shopping_groups_converts_and_sorts():
    conn = connect(os.environ["DB_PATH"])
    eid = create_event(conn, "Einkauf", "2027-07-01", "2027-07-01")
    w = new_token(conn, eid, "write")
    p = ok("POST", "/participants", w, {"name": "Anna"})[0]
    ok("PUT", "/presence", w, {"participant_id": p["id"], "day": "2027-07-01", "present": True})
    rid = ok("POST", "/recipes", w, {"name": "Teig", "persons": 1, "items": [
        {"amount": 1, "unit": "EL", "name": "Mehl", "note": "gesiebt"}, {"amount": 200, "unit": "g", "name": "Mehl"},
        {"amount": 0.5, "unit": "kg", "name": "mehl"}, {"amount": 2, "unit": "", "name": "Zwiebeln"},
        {"amount": 100, "unit": "g", "name": "Zwiebel"}, {"amount": 1, "unit": "Tasse", "name": "Milch"},
        {"amount": 3, "unit": "Zehe", "name": "Knoblauch"}, {"name": "Salz"}]})[0]["id"]
    ok("POST", "/meals", w, {"day": "2027-07-01", "slot": "mittags", "recipe_id": rid})
    ok("POST", "/shopping", w, {"name": "Apfel", "amount": 6, "note": "rot"})
    lines = ok("GET", "/shopping", w)
    by_name = {x["name"]: x for x in lines}
    assert by_name["Mehl"]["quantity"] == "709 g"  # 9 + 200 + 500
    assert by_name["Zwiebel"]["quantity"] == "4 Stück"  # 2 + 100 g (80 g je Stück), aufgerundet
    assert by_name["Milch"]["quantity"] == "250 ml" and by_name["Knoblauch"]["quantity"] == "1 Stück"
    assert by_name["Salz"]["quantity"] == "" and by_name["Apfel"]["quantity"] == "6 Stück" and by_name["Apfel"]["note"] == "rot"
    assert by_name["Mehl"]["note"] == "gesiebt"
    sorts = [x["category"]["sort"] for x in lines]
    assert sorts == sorted(sorts)  # nach Reihenfolge der Kategorien
    assert [x["name"] for x in lines if x["category"]["id"] == "obst_gemuese"] == ["Apfel", "Knoblauch", "Zwiebel"]
    done = ok("PUT", "/shopping/ingredient", w, {"key": by_name["Knoblauch"]["key"], "checked": True})
    group = [x["name"] for x in done if x["category"]["id"] == "obst_gemuese"]
    assert group == ["Apfel", "Zwiebel", "Knoblauch"]  # Erledigtes steht in der Gruppe unten


def test_limits_for_factor_and_amount():
    data = ok("GET", "/export", W)
    for factor in (50, 0.3, "nan"):
        status, _ = call("POST", "/participants", W, {"name": f"Grenze {factor}", "factor": factor})
        assert status == 400, factor
        data["participants"][0]["factor"] = factor
        assert call("POST", "/event/import", W, {"data": data})[0] == 400, factor
    cat = ok("POST", "/costs/categories", W, {"name": "Grenzbetrag"})["categories"]
    cid = next(c["id"] for c in cat if c["name"] == "Grenzbetrag")
    pid = ok("GET", "/participants", W)[0]["id"]
    for amount in ("inf", "1e30", "nan", "1000001"):
        body = {"category_id": cid, "payer_id": pid, "description": "x", "amount": amount}
        assert call("POST", "/costs/expenses", W, body)[0] == 400, amount


def test_slow_secret_and_mail_do_not_block_others():
    def quick_while(body):
        t = threading.Thread(target=call, args=("POST", "/events", None, body))
        t.start()
        time.sleep(0.2)
        start = time.time()
        ok("GET", "/event", W)
        duration = time.time() - start
        t.join()
        assert duration < 0.5, duration

    quick_while({"secret": "falsch"})
    original = mail.send
    try:
        def slow(*a, **k):
            time.sleep(1.5)
            raise mail.MailError("Zeitüberschreitung")
        mail.send = slow
        quick_while({"secret": "geheim", "name": "Langsame Mail", "email": "a@example.org"})
    finally:
        mail.send = original
    assert not conn.execute("SELECT 1 FROM events WHERE name = 'Langsame Mail'").fetchone()


def own_event(name):
    eid = create_event(conn, name, "2027-03-01", "2027-03-05")
    return eid, new_token(conn, eid, "write")


def test_negative_content_length_is_rejected():
    for value in ("-1", "abc"):
        c = http.client.HTTPConnection("127.0.0.1", server.server_address[1], timeout=5)
        c.putrequest("POST", "/api/events")
        c.putheader("Content-Length", value)
        c.endheaders()
        assert c.getresponse().status == 400, value
        c.close()


def test_idle_connection_is_closed_without_error():
    errors = []
    old_timeout, old_log, old_error = main.Handler.timeout, main.Handler.log_message, server.handle_error
    main.Handler.timeout, main.Handler.log_message = 0.5, LOG_MESSAGE
    server.handle_error = lambda *a: errors.append(a)
    try:
        with socket.create_connection(server.server_address, timeout=5) as c:
            assert c.recv(10) == b""
        time.sleep(0.2)
    finally:
        main.Handler.timeout, main.Handler.log_message, server.handle_error = old_timeout, old_log, old_error
    assert not errors


def test_secret_fails_are_limited_per_client():
    main.SECRET_FAILS.clear()
    body = {"secret": "falsch", "name": "A", "email": "a@b.de"}
    for _ in range(main.SECRET_MAX_FAILS):
        assert call("POST", "/events", None, body)[0] == 403
    assert call("POST", "/events", None, {**body, "secret": "geheim"})[0] == 429
    os.environ["TRUST_PROXY"] = "1"  # anderer Absender hinter dem Proxy ist nicht gesperrt
    try:
        req = urllib.request.Request(BASE + "/api/events", data=json.dumps(body).encode(),
                                     headers={"X-Forwarded-For": "203.0.113.7"})
        try:
            urllib.request.urlopen(req)
        except urllib.error.HTTPError as e:
            assert e.code == 403
    finally:
        del os.environ["TRUST_PROXY"]
        main.SECRET_FAILS.clear()


def test_static_files_forbid_framing():
    with urllib.request.urlopen(BASE + "/") as r:
        assert "frame-ancestors 'none'" in r.headers["Content-Security-Policy"]


def test_range_cannot_drop_entries_and_export_stays_importable():
    eid, t = own_event("Zeitraum")
    pid = ok("POST", "/participants", t, {"name": "Anna"})[0]["id"]
    ok("PUT", "/presence", t, {"participant_id": pid, "day": "2027-03-05", "present": True})
    ok("POST", "/meals", t, {"day": "2027-03-04", "slot": "abends", "description": "Suppe"})
    short = {"name": "Zeitraum", "date_from": "2027-03-01", "date_to": "2027-03-03"}
    status, data = call("PATCH", "/event", t, short)
    assert status == 400 and "05.03." in data["error"] and "04.03." in data["error"]
    assert call("PATCH", "/event", t, {"name": "Zeitraum", "date_from": "", "date_to": ""})[0] == 400
    # Altbestand außerhalb des Zeitraums: blockiert nichts und fehlt im Export
    conn.execute("UPDATE events SET date_to = '2027-03-03' WHERE id = ?", (eid,))
    conn.commit()
    ok("PATCH", "/event", t, short)
    export = ok("GET", "/export", t)
    assert export["presence"] == [] and export["meals"] == []
    ok("POST", "/event/import", t, {"data": export})


def test_name_without_control_characters():
    _, t = own_event("Steuerzeichen")
    assert call("PATCH", "/event", t, {"name": "a\nb", "date_from": "", "date_to": ""})[0] == 400


def test_import_drops_other_links():
    _, t = own_event("Links")
    data = ok("GET", "/export", t)
    data["recipes"] = [{"name": "A", "persons": 1, "link": "javascript:alert(1)", "items": []},
                       {"name": "B", "persons": 1, "link": "https://example.org", "items": []}]
    ok("POST", "/event/import", t, {"data": data})
    assert [r["link"] for r in ok("GET", "/recipes", t)] == ["", "https://example.org"]


def test_new_participant_joins_travel_category():
    _, t = own_event("Fahrtkosten")
    ok("POST", "/costs/categories", t, {"name": "Fahrtkosten"})
    ok("POST", "/costs/categories", t, {"name": "Bier"})
    pid = ok("POST", "/participants", t, {"name": "Spät"})[0]["id"]
    cats = {c["name"]: c["participant_ids"] for c in ok("GET", "/costs", t)["categories"]}
    assert cats == {"Fahrtkosten": [pid], "Bier": []}


def test_package_sizes_synonyms_and_container_hint():
    old = supermarkt.PATH
    supermarkt.PATH = os.path.join(ROOT_DIR, "app", "supermarkt.json")  # die echten Werte prüfen
    try:
        find, convert = supermarkt.find, supermarkt.convert
        for name, unit, amount in (("Eier", "Packung", 10), ("Mais", "Dose", 285), ("Toilettenpapier", "Packung", 8),
                                   ("Zwiebel", "Beutel", 10), ("Passierte Tomaten", "Glas", 690)):
            assert convert(1, unit, find(name))[0] == amount, name
        for alias, name in (("Sprudel", "Mineralwasser"), ("Klopapier", "Toilettenpapier"), ("Fanta", "Orangenlimonade"),
                            ("Holzkohle", "Grillkohle"), ("Grillwurst", "Bratwurst"), ("Becher", "Pappbecher")):
            assert find(alias)["name"] == name, alias
        beans = find("Kidneybohnen")
        assert supermarkt.containers(250, beans) == "≈ 1 Dose"
        assert supermarkt.containers(500, beans) == "≈ 2 Dosen"
        paste = find("Tomatenmark")
        assert supermarkt.containers(400, paste, "glas") == "≈ 2 Gläser"
        eid, t = own_event("Packungen")
        pid = ok("POST", "/participants", t, {"name": "Anna"})[0]["id"]
        ok("PUT", "/presence", t, {"participant_id": pid, "day": "2027-03-02", "present": True})
        data = ok("GET", "/export", t)
        data["recipes"] = [{"name": "Chili", "persons": 1, "items": [
            {"name": "Kidneybohnen", "amount": 1, "unit": "Dose"}, {"name": "Kidneybohnen", "amount": 250, "unit": "g"}]}]
        ok("POST", "/event/import", t, {"data": data})
        rid = ok("GET", "/recipes", t)[0]["id"]
        ok("POST", "/meals", t, {"day": "2027-03-02", "slot": "abends", "recipe_id": rid})
        line = [x for x in ok("GET", "/shopping", t) if x["name"] == "Kidneybohnen"][0]
        assert line["quantity"] == "500 g (≈ 2 Dosen)", line["quantity"]
        assert supermarkt.containers(813, beans) == "≈ 3 Dosen"  # es fehlen nur 8 %
        assert supermarkt.containers(850, beans) == "≈ 4 Dosen"
        assert find("Stückige Tomaten")["name"] == "Gehackte Tomaten"
        for amount, unit in ((1, "Dose"), (400, "g"), (400, "g")):
            ok("POST", "/shopping", t, {"name": "Passierte Tomaten", "amount": amount, "unit": unit})
        own = [x for x in ok("GET", "/shopping", t) if x["name"] == "Passierte Tomaten"]
        assert len(own) == 3 and {x["total"] for x in own} == {"1,2 kg (≈ 3 Dosen)"}, own
        ok("PATCH", f"/shopping/{own[0]['id']}", t, {"checked": True})
        own = [x for x in ok("GET", "/shopping", t) if x["name"] == "Passierte Tomaten"]
        assert sorted(x["total"] for x in own) == ["400 g (≈ 1 Dose)", "800 g (≈ 2 Dosen)", "800 g (≈ 2 Dosen)"]
    finally:
        supermarkt.PATH = old


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print("ok", name)
    server.shutdown()
