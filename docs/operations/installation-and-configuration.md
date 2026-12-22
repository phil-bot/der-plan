# Installation und Konfiguration

DER PLAN läuft als einzelner Docker-Container. Es gibt keine weiteren Dienste und keine Datenbank-Software: Die Daten liegen in einer SQLite-Datei im Volume `/data`.

## Voraussetzungen

- Docker mit Docker Compose (v2)
- ein **SMTP-Server**, über den die App Mails versenden darf (siehe [E-Mail-Versand](#e-mail-versand))
- ein **Reverse-Proxy mit HTTPS** für den Betrieb im Internet (siehe [Reverse-Proxy](reverse-proxy.md)). Der Server selbst spricht nur HTTP.

Das Image `ghcr.io/phil-bot/der-plan` gibt es für `amd64` und `arm64` (zum Beispiel Raspberry Pi).

## Installation

    mkdir der-plan && cd der-plan
    curl -O https://raw.githubusercontent.com/phil-bot/der-plan/main/docker-compose.yml
    curl -o .env https://raw.githubusercontent.com/phil-bot/der-plan/main/.env.example
    # .env bearbeiten: BASE_URL, CREATE_SECRET und die SMTP-Daten setzen
    docker compose up -d

Danach ist die App unter `http://<Server>:8080` erreichbar. Beim ersten Start meldet das Log, dass noch keine Veranstaltung existiert. Die erste Veranstaltung legt man auf der Startseite an (Geheimwort nötig) oder über die [Kommandozeile](maintenance-and-cli.md#kommandozeile).

Die mitgelieferte `docker-compose.yml` veröffentlicht Port 8080 direkt. Hinter einem Reverse-Proxy braucht man diese Portfreigabe nicht, ein Beispiel für Traefik steht unter [Reverse-Proxy](reverse-proxy.md).

### Image-Tags

| Tag | Bedeutung |
|---|---|
| `latest` | Letzte stabile Version (`vX.Y.Z`). |
| `X.Y.Z`, `X.Y` | Feste Version beziehungsweise letzte Version einer Linie. |
| `edge` | Aktueller Stand des Hauptzweigs, kann unfertig sein. |
| `sha-…` | Ein bestimmter Commit. |

Vorabversionen (Tags mit Bindestrich wie `v1.1.0-rc1`) erscheinen nicht unter `latest`. Wer Überraschungen vermeiden will, trägt in der `docker-compose.yml` eine feste Version statt `latest` ein.

## Konfiguration

Die Konfiguration läuft **ausschließlich über Umgebungsvariablen**. Die mitgelieferte `docker-compose.yml` liest sie aus der Datei `.env` im selben Ordner (Vorlage: `.env.example`).

| Variable | Standard | Bedeutung |
|---|---|---|
| `BASE_URL` | `http://localhost:8080` | Öffentliche Adresse der App, **ohne** Pfad und ohne abschließenden Schrägstrich. Sie bildet die Links in den Mails, den Lese-Link im Teilen-Dialog und die Ausgabe der Kommandozeile. Mit falschem Wert zeigen alle diese Links ins Leere. |
| `CREATE_SECRET` | leer | Geheimwort zum Anlegen neuer Veranstaltungen. **Ohne Wert ist das Anlegen deaktiviert.** |
| `MAX_EVENTS_PER_DAY` | `10` | Höchstzahl neu angelegter (oder importierter) Veranstaltungen innerhalb von 24 Stunden. |
| `SMTP_HOST` | leer | SMTP-Server. **Ohne Wert ist das Anlegen deaktiviert** (außer im Testmodus `MAIL_MODE=log`). |
| `SMTP_PORT` | `587` | `587` für STARTTLS, `465` für SSL. |
| `SMTP_USER` | leer | Benutzername. Ist er leer, wird ohne Anmeldung gesendet. |
| `SMTP_PASSWORD` | leer | Passwort. |
| `SMTP_FROM` | leer | Absender, zum Beispiel `DER PLAN <plan@example.de>`. |
| `MAIL_MODE` | leer | `log`: nur zum Testen. Mails werden **nicht gesendet**, sondern in die Logs geschrieben, samt der Links. |
| `TRUST_PROXY` | leer | `1`: Der Absender wird aus `X-Forwarded-For` gelesen (letzter Eintrag). **Hinter einem Reverse-Proxy setzen**, sonst gelten alle Nutzer als ein Absender, und 5 falsche Geheimwörter sperren das Anlegen für alle. Ohne Proxy leer lassen, weil sich der Header sonst fälschen lässt. |

Diese Variablen sind im Image bereits gesetzt und werden normalerweise nicht geändert:

| Variable | Wert im Image | Bedeutung |
|---|---|---|
| `DB_PATH` | `/data/app.db` | Pfad der SQLite-Datei. |
| `PORT` | `8080` | Port im Container. Der Healthcheck des Images prüft fest Port 8080. Will man einen anderen Port nach außen, ändert man die Portfreigabe (`"9000:8080"`), nicht `PORT`. |
| `APP_VERSION` | Git-Tag, sonst `dev` | Wird beim Build gesetzt und in der Fußzeile des Seitenmenüs angezeigt. |

Die `docker-compose.yml` reicht nur die Variablen der ersten Tabelle weiter.

### Was deaktiviert ist, solange etwas fehlt

Das **Anlegen** neuer Veranstaltungen (und der Import als neue Veranstaltung) braucht gleichzeitig `CREATE_SECRET` und einen Mailversand (`SMTP_HOST` oder `MAIL_MODE=log`). Fehlt eines davon, schreibt der Server beim Start einen Hinweis ins Log, und die Startseite meldet beim Absenden einen Fehler. Bereits angelegte Veranstaltungen laufen unabhängig davon weiter.

### E-Mail-Versand

- Für Port 465 wird SSL verwendet, für jeden anderen Port **STARTTLS**. Ein SMTP-Server ohne STARTTLS (zum Beispiel unverschlüsselt auf Port 25) wird nicht unterstützt.
- Das Serverzertifikat wird geprüft. Selbstsignierte Zertifikate führen zu einem Fehler.
- Zeitlimit pro Verbindung: 20 Sekunden.
- Gesendet werden: die Zugangsmail beim Anlegen und der Export vor der automatischen Löschung (mit JSON-Anhang).
- Schlägt der Versand beim Anlegen fehl, wird die Veranstaltung wieder entfernt, und die Nutzer sehen eine Fehlermeldung.

`MAIL_MODE=log` gehört **nicht in den Produktivbetrieb**. Die Links stehen dann im Klartext in den Logs. Außerdem gilt der Export vor der automatischen Löschung als „gesendet“, obwohl er nirgends ankommt: Veranstaltungen mit hinterlegter Adresse würden ohne echten Export gelöscht.

## Daten und Rechte

- Das Image läuft als Benutzer `appuser` (UID 1000). Die Daten liegen im Volume `/data`.
- Mit einem benannten Docker-Volume (Standard der `docker-compose.yml`) sind keine Rechte zu setzen.
- Nutzt man stattdessen einen **Ordner auf dem Host** (Bind-Mount), muss dieser dem Benutzer mit UID 1000 gehören: `chown 1000:1000 <Ordner>`.
- Es darf nur **eine** Instanz auf dieselbe Datenbank zugreifen. Der Server arbeitet mit einer einzigen SQLite-Verbindung und einer globalen Sperre. Mehrere Container auf derselben Datei sind nicht vorgesehen.

## Produktkatalog

Zutaten in Rezepten und Artikel der Einkaufsliste müssen im Produktkatalog stehen (`app/supermarkt.json`). Der Katalog ist Teil des Images und braucht keine Konfiguration. Wer ihn erweitern will, ersetzt die Datei per Bind-Mount, der Server liest sie bei jeder Änderung neu ein. Anleitung: [Produktkatalog erweitern](maintenance-and-cli.md#produktkatalog-erweitern).

## Lokal bauen

Statt das fertige Image zu laden:

    docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build

Das baut das Image aus dem Quelltext (`der-plan:local`). Ohne Docker, zum Ausprobieren:

    DB_PATH=./data/app.db CREATE_SECRET=geheim MAIL_MODE=log python3 -m app.main

Das startet den Server auf Port 8080 (Python 3.12, keine weiteren Pakete nötig).

## Nächste Schritte

- [Reverse-Proxy und HTTPS](reverse-proxy.md)
- [Backup und Update](backup-and-update.md)
- [Wartung und Kommandozeile](maintenance-and-cli.md)
