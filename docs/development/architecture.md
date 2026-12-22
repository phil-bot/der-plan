# Architektur

DER PLAN besteht aus einem Python-Server ohne Fremdpakete, einer SQLite-Datei und einem Frontend ohne Build-Schritt. Das ganze Projekt kommt ohne `pip install` und ohne `npm` aus.

## Überblick

    Browser (Vanilla-JS-Frontend, PWA)
        │  HTTP, JSON, Header "Authorization: Bearer <Code>"
        ▼
    Reverse-Proxy (TLS)  ──►  app/main.py  (ThreadingHTTPServer, Port 8080)
                                 │
                                 ├── app/db.py        Schema, Zugangscodes, Kopieren von Vorlagen
                                 ├── app/costs.py     Kosten, Salden, Ausgleich, Plätze, Fahrtkosten
                                 ├── app/recipes.py   Mengen, Mitessende, Einkaufsliste
                                 ├── app/supermarkt.py Produktkatalog (Namenssuche, Einheiten, Kategorien)
                                 ├── app/transfer.py  Export und Import
                                 ├── app/retention.py automatische Löschung
                                 ├── app/mail.py      SMTP-Versand
                                 └── app/cli.py       Betreiber-Kommandozeile
                                 ▼
                              SQLite (/data/app.db)

## Verzeichnisse

    app/                  Server (nur Standardbibliothek, Python 3.12)
      main.py             Routen, Prüfungen, HTTP-Handler, Startlogik
      db.py               Schema, Migration beim Start, Tokens, Standardwerte
      costs.py            Kostenverteilung, Salden, Ausgleich, Zimmer- und Fahrtplätze
      recipes.py          Mengenberechnung, Mitessende, zusammengefasste Einkaufsliste (rechnet mit dem Katalog)
      supermarkt.py       Produktkatalog: Namenssuche, Einheiten umrechnen, Kategorien, Vorschläge
      transfer.py         Export/Import (JSON-Format, Version)
      retention.py        Löschung nach einem Jahr ohne Aufruf
      mail.py             Mailversand (SMTP, Testmodus)
      cli.py              Befehle für den Betreiber
      supermarkt.json     Produktkatalog (Kategorien, Einheiten-Umrechnung, Produkte), vom Betreiber erweiterbar
    static/               Frontend, wird unverändert ausgeliefert
      index.html          eine Seite, lädt die Skripte in fester Reihenfolge
      sw.js, manifest.webmanifest   PWA
      css/                tokens, layout, controls, components, views, themes
      js/core/            Konfiguration, DOM-Helfer, Datum, Aktualisierung
      js/ui/              wiederverwendbare Bausteine (Formulare, Dialoge, Menü, Katalog, Produktzeile)
      js/views/           eine Datei je Tab
      js/app.js           Start, Tabs, Veranstaltung öffnen
    tests/                test_api.py, test_costs.py, supermarkt_test.json (fester Katalog für die Tests)
    docs/                 diese Dokumentation
    Dockerfile, docker-compose*.yml, .github/workflows/docker-publish.yml

## Grundprinzipien

- **Keine Abhängigkeiten.** Server nur mit der Python-Standardbibliothek, Frontend ohne Framework und ohne Build. Was hinzukommt, muss das rechtfertigen.
- **Kein Benutzerkonto.** Der Zugang ist ein Zufallscode (Magic-Link). Der Server hat keine Liste und keine Suche von Veranstaltungen.
- **Mandantentrennung.** Jede Abfrage ist an die Veranstaltung des Codes gebunden (`event_id`). IDs aus dem Request werden bei Zuordnungen gegen die Veranstaltung geprüft (`own_id`).
- **Geld in ganzen Cent.** Beträge sind Ganzzahlen (`amount_cents`). Verteilung und Rest-Cent liegen in `app/costs.py`. Kommazahlen im Betrag werden nur an der Schnittstelle gelesen (`euro_to_cents`).
- **Produktkatalog als Datei.** Zutaten und Einkaufsartikel müssen im Katalog `app/supermarkt.json` stehen. `app/supermarkt.py` liest ihn und prüft bei jedem Zugriff das Änderungsdatum der Datei (mtime): Eine Änderung gilt sofort, ohne Neustart. Eine fehlerhafte Datei lässt den letzten gültigen Stand aktiv. Gespeichert wird die Schreibweise des Katalogs, bereits gespeicherte Altdaten dürfen bleiben (Bestandsschutz). Die **Namenssuche steht zweimal** im Projekt, im Backend (`supermarkt.find`) und im Frontend (`js/ui/katalog.js`). Beide müssen dasselbe Ergebnis liefern.
- **Eine Personenliste.** Teilnehmer sind überall dieselbe Tabelle: Kosten, Anwesenheit, Köche, Mitbringer, Zimmer, Fahrten.
- **Schlüssel in Code und Datenbank sind deutsch oder englisch gemischt.** Tabs und Mahlzeiten heißen deutsch (`morgens`, `kosten`), Tabellen und Spalten englisch (`participants`, `amount_cents`). Das bleibt so, es ändert sich nichts an Daten oder Schnittstelle.

## Anfrageablauf

1. `Handler` (abgeleitet von `BaseHTTPRequestHandler`) nimmt die Anfrage an. Jede Anfrage läuft in einem eigenen Thread (`ThreadingHTTPServer`).
2. **GET außerhalb von `/api/`:** `/` und `/<Code>` (Muster `[A-Za-z0-9_-]{20,}`) liefern `index.html`. Alles andere wird aus `static/` geladen, mit Prüfung gegen Pfadausbrüche. Sonst 404.
3. **Alles unter `/api/`** (und alle anderen Methoden): Die erste passende Route aus der Liste `ROUTES` (Methode und Pfadmuster) gewinnt. Eine Route wird mit dem Dekorator `@route(Methode, Muster, auth=True, write=False, limit=MAX_BODY)` registriert. Ohne Treffer antwortet der Server `404 {"error": "Nicht gefunden"}`.
4. Bei POST, PUT und PATCH wird zuerst der **Body** gelesen: Eine negative oder ungültige `Content-Length` gibt 400, größer als das Limit der Route gibt 413, ungültiges JSON oder ein Body, der kein Objekt ist, gibt 400.
5. Bei den beiden Routen zum Anlegen (`secret=True`) wird zuerst das Geheimwort geprüft, unter einer eigenen Sperre (`SECRET_LOCK`). Die Verzögerung bei falschem Wert hält so keine anderen Anfragen auf. Danach läuft die Anfrage **unter einer globalen Sperre** (`LOCK`) auf der einen SQLite-Verbindung. Bei `auth=True` wird der Code aus dem Header `Authorization: Bearer …` aufgelöst (`resolve`). Ungültig: 401. Bei `write=True` und Lese-Link: 403.
6. Jeder authentifizierte Zugriff ruft `touch_event` auf und setzt damit den Tag des letzten Aufrufs (Grundlage der automatischen Löschung), auch `GET /api/revision`.
7. Der Handler `fn(ctx, match)` bekommt `ctx` mit `conn`, `eid` (Veranstaltung), `role` und `body` und gibt ein Dict oder eine Liste zurück. Der Server macht daraus JSON mit Status 200.
Langsame Arbeit (die Zugangsmail) hinterlegt der Handler in `ctx["after"]`; der Server führt sie nach Freigabe der Sperre aus. Code darin muss die Sperre für Datenbankzugriffe selbst nehmen.
8. Nach jeder erfolgreichen **schreibenden** Route (`write=True`) wird der Zähler `REVISIONS[event_id]` erhöht. Er speist `GET /api/revision` für die Live-Aktualisierung im Frontend.
9. Fehler laufen als `ApiError(status, message)`. Der Server rollt die Transaktion zurück und antwortet `{"error": "<Text>"}`. Alles Unerwartete wird als `Fehler bei <Methode> <Pfad>: …` geloggt, der Client sieht „Interner Fehler“ (500).

Antworten der API sind immer JSON mit `Cache-Control: no-store`. Statische Dateien tragen `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` und eine Content-Security-Policy (`default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'`), aber **keine** `Cache-Control`-Header. Es gibt kein CORS: Das Frontend läuft auf derselben Herkunft.

## Parallelität

Der Server arbeitet mit **einer** SQLite-Verbindung (`check_same_thread=False`) und einer **globalen Sperre**. Anfragen werden parallel angenommen, aber die Datenbankzugriffe laufen nacheinander. Der Mailversand und die Verzögerung beim Geheimwort liegen außerhalb der Sperre. Das hält die Logik einfach und ist für Gruppen im Bereich bis einiger Dutzend Personen je Veranstaltung ausreichend. Folge: nur **eine** Instanz je Datenbank, keine horizontale Skalierung.

## Sicherheitsmodell

- **Codes:** zufällig, in der Datenbank als Hash (`token_hash`). Für den Lese-Link zusätzlich im Klartext (`token_plain`), damit er im Teilen-Dialog wieder angezeigt werden kann. Es gibt höchstens einen aktiven Lese-Link je Veranstaltung.
- **Der Code in der Seitenadresse** (`/<Code>`) wird vom Frontend sofort in den Header `Authorization` übernommen, alle API-Aufrufe tragen ihn dort. Die Antworten der statischen Dateien setzen `no-referrer`, damit der Code nicht über Verweise abfließt.
- **Anlegen:** nur mit Geheimwort (`CREATE_SECRET`, Vergleich mit `hmac.compare_digest`, falsche Eingaben werden verzögert beantwortet und je Absender auf 5 in 10 Minuten begrenzt, nur im Speicher), Tageslimit und funktionierendem Mailversand. Die Links gehen ausschließlich per Mail raus, nie in der Antwort.
- **Eingaben:** Texte haben Längengrenzen, Beträge werden geprüft, Datumsfelder gegen den Zeitraum. Das Frontend setzt Inhalte nur über `esc()` in HTML ein.
- **Größen:** normale Anfragen bis 1 MB (`MAX_BODY`), Import bis 6 MB (`MAX_IMPORT_BODY`), höchstens 5000 Einträge je Liste im Import. Verbindungen ohne Daten werden nach 30 Sekunden geschlossen.

## Konfiguration

Alles über Umgebungsvariablen, siehe [Installation und Konfiguration](../operations/installation-and-configuration.md#konfiguration). Im Code werden sie beim Zugriff gelesen (zum Beispiel `public_url()` für `BASE_URL`), nicht gesammelt in einer Konfigurationsdatei.

## Hintergrundarbeit

Beim Start und danach alle 6 Stunden (Hintergrund-Thread `purge_forever`) läuft `retention.purge_expired` (Löschung abgelaufener Veranstaltungen, vorher Export per Mail, wenn eine Adresse hinterlegt ist). Die Sperre gilt nur für die Datenbankzugriffe, nicht für den Versand. Vor dem Löschen wird erneut geprüft, ob die Veranstaltung noch abgelaufen ist.

## Siehe auch

- [Datenmodell](data-model.md)
- [API](api.md)
- [Frontend](frontend.md)
- [Tests und Release](tests-and-release.md)
