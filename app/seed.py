"""Beispiel-Veranstaltung aus der Excel-Datei. Läuft nur, wenn noch keine Veranstaltung existiert.

Die Datei wird optional unter SEED_XLSX gelesen (Standard: /seed/Silvesternohe.xlsx) und nur
für die Einkaufsliste verwendet. Der Rest sind die Angaben aus dem Stand der Excel.
"""
import datetime
import json
import os
from app.db import create_event, new_token

# Teilnehmer (Personen und Familien) aus der Excel. Gruppe = Haushalt aus dem Blatt "Kosten".
PARTICIPANTS = [
    ("Sandra", "Sandra & Markus"), ("Markus", "Sandra & Markus"),
    ("Hanna", "Phil & Hanna"), ("Phil", "Phil & Hanna"),
    ("Jake", "Jake & Micha"), ("Micha", "Jake & Micha"),
    ("Björn", ""), ("Kaddel", ""), ("Carina", ""), ("Jule", ""), ("Frank", ""), ("Tiana", ""),
    ("Leuschs", "Familie"), ("Neumann", "Familie"),
]
# Blatt "Kosten": "Haus und Verpflegung" wird durch 12 geteilt und gilt für die 12 Einzelpersonen.
# Die beiden Familien sind dort nicht enthalten. Ohne Teiler: gleichmäßig auf diese 12 verteilt.
HAUS = ["Sandra", "Markus", "Hanna", "Phil", "Jake", "Micha", "Björn", "Kaddel", "Carina", "Jule", "Frank", "Tiana"]
# Blatt "Kosten": "Bier" wird durch 7 geteilt (Phil, Jake, Björn, Jule, Frank, Sandra, Markus).
BIER = ["Phil", "Jake", "Björn", "Jule", "Frank", "Sandra", "Markus"]
# (Liste, Text, Wer bringt es oder None). Packliste und Mitbringsel sind jetzt eine Liste.
WISHES = [
    ("Spiele", "Skyjo", "Sandra"),
    ("Mitbringsel", "Messerschleifmaterial", "Björn"),
    ("Mitbringsel", "Holz Zerkleinerungsmaterial", None),
    ("Mitbringsel", "Grill Anzünder", None),
    ("Mitbringsel", "Couch", "Björn"),
    ("Mitbringsel", "Kaffeevollautomat", None),
    ("Mitbringsel", "Microwelle", None),
    ("Mitbringsel", "Makita Staubsauger", None),
    ("Mitbringsel", "Gläser", "Leuschs"),
    ("Mitbringsel", "viel Lego", "Leuschs"),
    ("Wünsche", "Tischtennisschläger, falls 30 Klimaerwärmung", "Neumann"),
    ("Mitbringsel", "Schlitten", "Neumann"),
    ("Mitbringsel", "Sodastream", "Neumann"),
    ("Mitbringsel", "Gin Tonic + Wildberry", "Neumann"),
    ("Mitbringsel", "Flip7 - Voll fies, Pixies", "Neumann"),
    ("Mitbringsel", "Eiswürfelform", "Neumann"),
]
# Anwesenheit: Teilnehmer, von, bis (jeder Tag im Zeitraum wird angelegt)
PRESENCE = [("Leuschs", "2026-12-29", "2027-01-03"), ("Neumann", "2026-12-29", "2027-01-03")]
# (Tag, Mahlzeit, Gericht, Link, Koch oder None)
MEALS = [
    ("2026-12-29", "abends", "Spitzkohl-Curry", "https://www.rewe.de/rezepte/spitzkohl-curry/", "Carina"),
    ("2026-12-30", "mittags", "Nudelsalat", "", None),
    ("2026-12-30", "abends", "Ofengemüse mit Dip und Bratwurst", "", "Sandra"),
]


def read_shopping_items(path, sheet_name="Einkauf"):
    """Liest Spalte A (Artikel) und B (Notiz) aus einem Blatt. Nur Standardbibliothek (xlsx ist ein ZIP mit XML)."""
    import re
    import zipfile
    import xml.etree.ElementTree as ET
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
          "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}
    try:
        with zipfile.ZipFile(path) as z:
            wb = ET.fromstring(z.read("xl/workbook.xml"))
            rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
            rid = next((s.get("{%s}id" % ns["r"]) for s in wb.find("m:sheets", ns) if s.get("name") == sheet_name), None)
            if rid is None:
                return []
            target = [r.get("Target") for r in rels if r.get("Id") == rid][0].lstrip("/")
            sheet_path = target if target.startswith("xl/") else "xl/" + target
            shared = []
            if "xl/sharedStrings.xml" in z.namelist():
                sst = ET.fromstring(z.read("xl/sharedStrings.xml"))
                for si in sst.findall("m:si", ns):
                    shared.append("".join(t.text or "" for t in si.iter("{%s}t" % ns["m"])))
            sheet = ET.fromstring(z.read(sheet_path))
    except (KeyError, IndexError, OSError, ET.ParseError, zipfile.BadZipFile):
        return []

    def cell_text(c):
        if c is None:
            return ""
        if c.get("t") == "s":
            v = c.find("m:v", ns)
            return shared[int(v.text)] if v is not None else ""
        if c.get("t") == "inlineStr":
            return "".join(x.text or "" for x in c.iter("{%s}t" % ns["m"]))
        v = c.find("m:v", ns)
        return v.text if v is not None and v.text else ""

    items = []
    for row in sheet.iter("{%s}row" % ns["m"]):
        if int(row.get("r", "0")) < 2:
            continue
        cells = {re.match(r"[A-Z]+", c.get("r")).group(0): c for c in row.findall("m:c", ns)}
        name = cell_text(cells.get("A")).strip()
        note = cell_text(cells.get("B")).strip()
        if name:
            items.append((name, note))
    return items


def days_between(start, end):
    d = datetime.date.fromisoformat(start)
    last = datetime.date.fromisoformat(end)
    while d <= last:
        yield d.isoformat()
        d += datetime.timedelta(days=1)


def seed_example(conn, log=print):
    """Legt die Beispiel-Veranstaltung an, wenn noch keine existiert. Gibt Tokens zurück oder None."""
    if conn.execute("SELECT COUNT(*) FROM events").fetchone()[0]:
        return None
    eid = create_event(conn, "Beispiel: Excel-Daten", "2026-12-29", "2027-01-03")
    for name, group in PARTICIPANTS:
        conn.execute("INSERT INTO participants (event_id, name, group_name) VALUES (?, ?, ?)", (eid, name, group))
    pid = {r["name"]: r["id"] for r in conn.execute("SELECT id, name FROM participants WHERE event_id = ?", (eid,))}
    lid = {r["name"]: r["id"] for r in conn.execute("SELECT id, name FROM wish_lists WHERE event_id = ?", (eid,))}

    for cname, members, mode in (("Haus und Verpflegung", HAUS, "none"), ("Bier", BIER, "none")):
        conn.execute("INSERT INTO cost_categories (event_id, name, participant_ids, presence_mode) VALUES (?, ?, ?, ?)",
                     (eid, cname, json.dumps(sorted(pid[n] for n in members)), mode))
    conn.executemany("INSERT INTO wishes (event_id, list_id, text, participant_id) VALUES (?, ?, ?, ?)",
                     [(eid, lid[l], t, pid.get(w)) for l, t, w in WISHES])
    for name, start, end in PRESENCE:
        conn.executemany("INSERT OR IGNORE INTO presence (event_id, participant_id, day) VALUES (?, ?, ?)",
                         [(eid, pid[name], day) for day in days_between(start, end)])
    conn.executemany("INSERT INTO meals (event_id, day, slot, description, link, cook_id) VALUES (?, ?, ?, ?, ?, ?)",
                     [(eid, d, s, g, l, pid.get(k)) for d, s, g, l, k in MEALS])
    xlsx = os.environ.get("SEED_XLSX", "/seed/Silvesternohe.xlsx")
    items = read_shopping_items(xlsx) if os.path.exists(xlsx) else []
    conn.executemany("INSERT INTO shopping_items (event_id, name, note) VALUES (?, ?, ?)",
                     [(eid, n, note) for n, note in items])
    conn.commit()
    log(f"Beispiel-Veranstaltung angelegt: {len(PARTICIPANTS)} Teilnehmer, {len(items)} Einkaufsartikel.")
    return {"event_id": eid, "write": new_token(conn, eid, "write"), "read": new_token(conn, eid, "read")}
