# CLAUDE.md

Anweisungen für Claude (Claude Code und Chat) beim Arbeiten an diesem Repository.

## Projekt

**DER PLAN** ist eine selbst gehostete Web-App zur Planung einer gemeinsamen Veranstaltung (Kosten, Essen, Einkauf, Listen, Teilnehmer und Anwesenheit, Zimmer, Fahrgemeinschaften). Es gibt keine Benutzerkonten: Der Zugang läuft ausschließlich über Magic-Links (Token in der URL).

- Backend: Python 3.12, **nur Standardbibliothek** (`http.server`, `sqlite3`, `smtplib`), keine Laufzeit-Abhängigkeiten.
- Frontend: Vanilla-JS und CSS, **kein Build-Schritt**, installierbar als PWA.
- Datenbank: SQLite (eine Datei, `DB_PATH`, im Container `/data/app.db`).
- Auslieferung: Docker-Image `ghcr.io/phil-bot/der-plan` (amd64 und arm64), gebaut von GitHub Actions.
- Repo: `phil-bot/der-plan` (öffentlich), Lizenz MIT.

## Arbeitsregeln (verbindlich)

1. **Erst Plan, dann Umsetzung.** Vor jeder Änderung an Code oder Dateien kurz vorstellen, was geändert werden soll (betroffene Dateien, Vorgehen, Auswirkungen), und auf Rückmeldung warten. Nicht eigenmächtig losarbeiten.
2. **Immer ganze Dateien ausgeben**, keine Diffs, keine Teiländerungen, keine Platzhalter wie „… Rest unverändert“. Das gilt für Chat und Artefakte.
3. **Bei Unklarheit nachfragen**, statt lange zu überlegen oder zu raten. Klärende Fragen kommen vor der Antwort.
4. Wenn Dateien oder Code benötigt werden und noch nicht vorliegen: zuerst um Upload oder Paste bitten und darauf warten.
5. **Sprache:** Antworten, Code-Kommentare, Docstrings, Commit-Nachrichten, UI-Texte, Fehlermeldungen und Doku auf **Deutsch**. Bezeichner im Backend sind englisch, Dateinamen im Frontend (`js/views/*`, `js/ui/*`) deutsch. Ordner und Dateinamen unter `docs/` sind englisch, der Inhalt ist deutsch.
6. **Datenbank-Änderungen und Migrationen:** keine Pauschalregel. Ob und wie ein bestehendes Schema angepasst wird, hängt von der Aufgabe ab und wird im Plan ausdrücklich angesprochen. Es existiert mindestens eine produktive Veranstaltung, deren Daten nicht verloren gehen dürfen.
7. Nach Änderungen die Tests ausführen (siehe unten) und das Ergebnis nennen. Neue Funktionen bekommen Tests in `tests/`.
8. Keine neuen Abhängigkeiten (Python-Pakete, npm, CDN-Einbindungen) ohne ausdrückliche Zustimmung.

## Befehle

```bash
# Tests (kein pytest nötig, die Dateien laufen als Skripte)
python3 tests/test_costs.py
python3 tests/test_api.py

# Server lokal starten (Port 8080, Datenbank in ./data/app.db)
DB_PATH=./data/app.db CREATE_SECRET=geheim MAIL_MODE=log python3 -m app.main

# Image lokal bauen und starten
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build

# Betreiber-CLI (im Container oder lokal mit gesetztem DB_PATH)
python3 -m app.cli events | new-event "Name" [von] [bis] | token <id> write|read | revoke <id> | delete <id>
```

`local_test.sh` ist ein persönliches Hilfsskript des Maintainers (entpackt `../der-plan.zip`, testet, baut). Nicht darauf verlassen und nicht verändern, außer auf Wunsch.

Konfiguration nur über Umgebungsvariablen (siehe `.env.example`): `BASE_URL`, `CREATE_SECRET`, `MAX_EVENTS_PER_DAY`, `SMTP_HOST/PORT/USER/PASSWORD/FROM`, `MAIL_MODE=log` (nur Test), `TRUST_PROXY` (hinter Reverse-Proxy), `DB_PATH`, `PORT`, `APP_VERSION`.

## Repository-Struktur

```
app/
  main.py        HTTP-Server, Routing (@route), alle API-Endpunkte, Hintergrund-Löschung
  db.py          SQLite-Schema, Token-Verwaltung, Anlegen/Kopieren von Veranstaltungen
  costs.py       Kostenlogik (Cent-Rechnung, Faktor, Anwesenheitstage, Ausgleich, Fahrtkosten)
  recipes.py     Rezepte, Hochrechnung auf Anwesende, zusammengezählte Einkaufsliste (rechnet mit dem Katalog)
  supermarkt.py  Produktkatalog: Namenssuche (Plural, Umlaute), Einheiten umrechnen, Kategorien, Vorschläge für das Frontend
  transfer.py    JSON-Export und -Import einer Veranstaltung (Formatversion VERSION)
  retention.py   Automatische Löschung nach 1 Jahr ohne Aufruf
  mail.py        SMTP-Versand (Anhänge möglich), MAIL_MODE=log
  cli.py         Betreiber-Kommandozeile
  supermarkt.json  Produktkatalog (Kategorien, Einheiten-Umrechnung, Produkte), vom Betreiber erweiterbar, wird bei Änderung neu gelesen
static/
  index.html     einzige HTML-Seite (Startseite und Veranstaltung)
  sw.js          Service Worker (Shell-Cache, nie API)
  css/           tokens, layout, controls, components, views, themes
  js/core/       config (TOKEN, TABS, SLOTS), dom (Helfer, api, act, Icons), datum, refresh
  js/ui/         wiederverwendbare UI-Teile (formulare, karte, personen, teilen, faktor, farben, installieren, katalog mit Vorschlagslisten, produktzeile für Produkt/Menge/Einheit/Notiz, verlauf mit Seitenmenü)
  js/views/      ein Tab je Datei (kosten, einkauf, essen, listen, anwesenheit, planung, einstellungen)
  js/app.js      Tabs, Rendering, Start (Anlegen/Import), Kopfzeile, Fußzeile im Seitenmenü
tests/           test_api.py (Server im Thread, temporäre DB), test_costs.py (reine Logik)
docs/            Dokumentation nach Zielgruppe (Einstieg: docs/README.md)
  guide/         Anleitung für Nutzer, je Thema eine Datei (Zugang, Teilnehmer, Kosten, Essen, Listen, Zimmer, Fahrten, Export/Löschung, App)
  operations/    Betrieb: Installation und Konfiguration, Reverse-Proxy (Traefik), Backup und Update, Wartung und CLI
  development/   Architektur, Datenmodell, API, Frontend, Tests und Release
demo-import.json   anonymisierte Beispieldaten für den Import
.github/workflows/docker-publish.yml  Tests, Image-Build, Release
```

## Backend-Konventionen

- **Routing:** Endpunkte werden in `main.py` mit `@route(METHOD, regex, auth=True, write=False, limit=MAX_BODY)` registriert. Handler haben die Signatur `fn(ctx, match)`; `ctx` enthält `conn`, `eid`, `role`, `body`. Schreibende Endpunkte setzen `write=True` (verlangt Bearbeiten-Link und erhöht die Revision, die das Frontend zum Nachladen nutzt). Zimmer und Fahrten werden generisch über `register(...)` angelegt.
- **Nebenläufigkeit:** Eine gemeinsame SQLite-Verbindung, jede Anfrage läuft unter dem globalen `LOCK`. Auch die Hintergrund-Löschung (`purge_once`) nimmt diesen Lock. Keine zweite Verbindung öffnen.
- **Fehler:** Für erwartbare Fehler `ApiError(status, "Meldung auf Deutsch")` werfen. Unerwartete Ausnahmen landen nur im Log, der Client bekommt „Interner Fehler“. Vor Fehlerantworten wird `rollback()` aufgerufen.
- **Eingaben validieren** mit den vorhandenen Helfern (`text`, `optional_text`, `number`, `valid_date`, `euro_to_cents`, `own_id`, `safe_link`). `own_id` prüft, dass referenzierte IDs zur selben Veranstaltung gehören. Neue Tabellen mit Fremdschlüsseln gehören in `OWNED`, wenn sie so geprüft werden müssen.
- **Mandantentrennung:** Jede Tabelle hängt über `event_id` an einer Veranstaltung, alle Abfragen filtern danach. `ON DELETE CASCADE` räumt beim Löschen auf.
- **Geld** wird immer in ganzzahligen Cent gerechnet (`amount_cents`). Rest-Cent werden deterministisch verteilt (`split_share`, `weighted_share`), die Summe muss stimmen.
- **Teilnehmer-Faktor** (`participants.factor`): 0 bis 9 in 0,25er-Schritten (Kind, Kleinkind, Familie usw.). Faktor 0 (Baby, Tier) wird nur aufgezählt und fließt in keine Berechnung ein (Preis, Betten, Essen). Der Faktor gilt immer bei Kosten und bei der Hochrechnung der Rezepte.
- **Schema:** `SCHEMA` in `db.py` (`CREATE TABLE IF NOT EXISTS`). Für bestehende Datenbanken ergänzt `add_missing_columns` fehlende Spalten per `ALTER TABLE`. Was bei Schema-Änderungen zu tun ist, siehe Arbeitsregel 6.
- **Export/Import:** `transfer.py` arbeitet mit Namen statt IDs, enthält keine Links und keine E-Mail-Adresse. Alte Exportdateien müssen importierbar bleiben (siehe Test `test_old_export_without_details_still_imports`). Bei Formatänderungen `VERSION` beachten. Import ist alles oder nichts.
- **Produktkatalog:** Zutaten in Rezepten und Einkaufsartikel (`shopping_items`) müssen im Katalog stehen (`catalog_item` in `main.py`: Name, Menge, Einheit). Gespeichert wird die Katalog-Schreibweise. Mit Menge ist nur eine Einheit aus `allowed_units` des Produkts erlaubt (Katalog-Feld `units`, sonst Automatik), ohne Menge entfällt die Einheit. Bereits gespeicherte, unveränderte (Name, Einheit)-Paare bleiben erlaubt (Bestandsschutz), der Import prüft nichts. Rezept-Zutaten und eigene Artikel haben dieselben Felder: Produkt, Menge, Einheit, Notiz (`recipe_items.note`, `shopping_items.amount/unit`). Beim ersten Start mit den neuen Spalten wandelt `migrate_shopping_notes` eindeutige Notizen („500 g“) einmalig in Menge und Einheit um. Die Einkaufsliste rechnet Zutaten in die Katalog-Einheit um (`supermarkt.convert`) und liefert zu jeder Zeile `category` (Zeilen ohne Treffer: „Nicht im Katalog“, zuletzt). Die Namenssuche steht doppelt im Backend (`supermarkt.find`) und im Frontend (`katalog.js`), beide müssen gleich bleiben.
- **Standardlisten** für neue Veranstaltungen: „Mitbringsel“ und „Spiele“ (`DEFAULT_LISTS`).

## Sicherheit und Datenschutz

- Zugang nur per Token im `Authorization: Bearer`-Header. Es gibt keine Liste oder Suche von Veranstaltungen. Der Bearbeiten-Token wird nur als SHA-256-Hash gespeichert, der Lese-Token zusätzlich im Klartext (damit er dauerhaft angezeigt werden kann). Es gibt höchstens einen aktiven Lese-Link; ein neuer macht den alten ungültig.
- Token dürfen nicht in Logs landen (`log_message` maskiert sie) und nicht in Fehlermeldungen oder Exporten.
- Anlegen nur mit `CREATE_SECRET` (Vergleich mit `hmac.compare_digest`, Verzögerung bei falschem Wert, höchstens 5 Fehlversuche in 10 Minuten je Absender), mit konfiguriertem Mailversand und innerhalb von `MAX_EVENTS_PER_DAY`. Die E-Mail-Adresse ist beim Anlegen Pflicht, wird aber nur auf Wunsch gespeichert (nur für den Export vor der Löschung).
- Automatische Löschung: 1 Jahr ohne Aufruf (`retention.py`). Ist eine Adresse hinterlegt, geht vorher ein JSON-Export per Mail raus; schlägt der Versand fehl, wird nicht gelöscht.
- Content-Security-Policy ist streng (`default-src 'self'`): **keine Inline-Skripte, keine externen Ressourcen, keine CDN-Einbindungen.** Ausgaben im Frontend immer mit `esc()` escapen.

## Frontend-Konventionen

- **Keine ES-Module.** Alle Skripte sind klassische `<script>`-Tags mit `"use strict"` und teilen sich den globalen Scope. Die **Reihenfolge in `index.html` ist wichtig** (core, ui, views, zuletzt `app.js`).
- **Neue Datei im Frontend** muss an zwei Stellen eingetragen werden: `<script>`/`<link>` in `static/index.html` **und** die Liste `SHELL` in `static/sw.js`.
- **Service Worker:** Bei jeder Änderung an Dateien in `static/` die Konstante `CACHE` in `sw.js` hochzählen (`der-plan-shell-vNN`), sonst bleibt der Offline-Bestand alt. Der Service Worker holt Dateien zuerst vom Netz und nutzt den Cache nur offline. API-Aufrufe werden nie gecacht.
- **Tabs:** Definiert in `core/config.js` (`TABS`), Icons und Renderer in `app.js` (`TAB_ICONS`, `RENDERERS`). Ein neuer Tab braucht Eintrag, Icon, Renderer und Datei in `js/views/`.
- **API-Aufrufe** über `api()` (wirft bei Fehlern) und `act()` (wie `api()`, zeigt Fehler zusätzlich als Hinweis) aus `core/dom.js`. Keine von beiden lädt neu, die Ansicht rendert sich nach dem Speichern selbst. Zugangs-Token und Basis-Pfad kommen aus `core/config.js`.
- **Nur-Lesen-Rolle:** `renderView` deaktiviert alle Bedienelemente, außer sie tragen `data-allow-read` (bzw. `data-goto`, `data-meal`). Neue Bedienelemente müssen mit Lese-Link geprüft werden.
- **Live-Aktualisierung** nur in `LIVE_TABS` (Einkauf, Listen) per Revision-Abfrage alle 3 Sekunden. Es wird nie etwas ersetzt, während jemand tippt, ein Dialog offen ist oder ungespeicherte Eingaben existieren (`refreshIfIdle`, `hasUnsavedInput`). Neue Formulare und Bearbeiten-Modi müssen dazu passen.
- **Mobil zuerst:** Kein Zoom beim Fokus in Eingabefelder, bei schmalem Display werden Tab-Beschriftungen ausgeblendet (nur Icon). Theme (hell/dunkel) läuft über CSS-Variablen in `tokens.css` und `themes.css`.
- **Bedienkonzept:** Formulare zum Hinzufügen sind eingeklappt und per „+“ einblendbar; Löschen-Buttons erscheinen nur im geöffneten Bearbeiten-Modus; „Abbrechen“ nur bei eingeblendeten Eingabefeldern.

## Tests

- `tests/test_costs.py`: reine Logik der Kostenverteilung (Cent-Summen, Anwesenheitstage, Ausgleich).
- `tests/test_api.py`: startet den echten Server in einem Thread mit temporärer Datenbank (`CREATE_SECRET=geheim`, `MAIL_MODE=log`, Mails werden abgefangen). Es gibt eine gemeinsame Test-Veranstaltung (Anna und Ben in der Gruppe „Anna & Ben“, Carla, David) mit Bearbeiten- und Lese-Code; darüber hinaus legt jeder Test seine Daten selbst an und benennt sie eindeutig. Die App selbst legt keine Beispieldaten an. Der Produktkatalog der Tests ist fest (`tests/supermarkt_test.json`, gesetzt über `supermarkt.PATH`), damit Erweiterungen der echten `supermarkt.json` die Tests nicht ändern. Neue Tests als `test_...`-Funktion in dieselbe Datei; sie werden automatisch ausgeführt.
- Die CI führt beide Dateien aus, bevor das Image gebaut wird. Ein roter Test blockiert das Veröffentlichen.

## Release und CI

- Workflow `.github/workflows/docker-publish.yml`: Tests → Multi-Arch-Build (amd64, arm64) → Push nach `ghcr.io/phil-bot/der-plan` → bei Versions-Tags GitHub-Release.
- Tags: `edge` (main), `latest` nur bei stabilen Version-Tags `vX.Y.Z` (Tags mit Bindestrich wie `v1.1.0-rc1` sind Vorabversionen), dazu `X.Y.Z`, `X.Y` und `sha`. Pull Requests bauen, pushen aber nicht.
- Die Version in der Fußzeile des Seitenmenüs kommt aus dem Build-Argument `APP_VERSION` (Git-Tag, sonst `dev`) über die Umgebungsvariable und `GET /api/version` (ohne Anmeldung, damit sie auch auf der Startseite im Seitenmenü steht) sowie `GET /api/event`.
- Das Image läuft als Benutzer `appuser` (UID 1000), Daten im Volume `/data`.

## Dokumentation

- `README.md` bleibt kurz (Überblick, Installation, Update, Tests, Verzeichnis der Doku). Ausführliches gehört nach `docs/`, Einstieg ist `docs/README.md`.
- Die Doku wird **im selben Zug** wie die Änderung angepasst:

| Änderung | Datei |
|---|---|
| Sichtbares Verhalten (Funktion, Text, Ablauf) | passende Datei in `docs/guide/` |
| Umgebungsvariable, Docker, Proxy, Backup, Update, CLI, Fehlermeldungen des Servers | `docs/operations/` |
| Neue oder geänderte Route | `docs/development/api.md` |
| Neue Tabelle oder Spalte, Export-Format | `docs/development/data-model.md` |
| Neue Datei oder Konvention im Frontend | `docs/development/frontend.md` |
| Neue Regel für Mitwirkende | `CLAUDE.md` |

- Die Doku beschreibt den Stand des Codes. Aussagen, die sich nicht am Code belegen lassen, gehören nicht hinein.
