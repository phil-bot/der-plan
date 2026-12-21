# Tests und Release

## Tests ausführen

Python 3.12 genügt, es sind keine Pakete nötig:

    python3 tests/test_costs.py
    python3 tests/test_api.py

Beide Dateien laufen auch ohne Test-Framework: Am Ende führt `__main__` alle Funktionen `test_…` aus und gibt `ok <Name>` aus. Ein Fehler bricht mit einer Ausnahme ab. Die CI macht genau das (Schritte „Tests der Kostenlogik“ und „Tests der API“). Ein roter Test verhindert den Bau des Images.

### test_costs.py

Reine Logik aus `app/costs.py`: exakte Cent-Summen, Rest-Cent, Verteilung nach Anwesenheitstagen, Salden und Ausgleich, Faktor 0.

### test_api.py

Startet den **echten Server** in einem Thread auf einem zufälligen Port mit temporärer Datenbank (`CREATE_SECRET=geheim`, `MAIL_MODE=log`). Mails werden abgefangen (`mail.send` wird ersetzt, die Mails stehen in `MAILS`).

Zum Aufbau gehört eine gemeinsame Test-Veranstaltung mit den Teilnehmern Anna und Ben (Gruppe „Anna & Ben“), Carla und David sowie je einem Bearbeiten- (`W`) und Lese-Code (`R`). Hilfsfunktionen: `call(method, path, token, body)` (liefert Status und Antwort), `ok(...)` (erwartet 200 und liefert die Antwort) und `person(name)`.

Die Tests decken ab: Zugang und Rollen, Anlegen mit Geheimwort und Adresse, Lese-Link (ein aktiver, Ersetzen, sichtbar für Bearbeiter), Kosten (Verteilungsarten, Kategorien löschen), Anwesenheit und Uhrzeiten, Gerichte, Rezepte, Mengen und Einkaufsliste, Gruppen, Faktor, Listen und Wünsche, Zimmer und Fahrten, Export und Import (auch ältere Dateien), Vorlage kopieren, Aufbewahrung und Löschung (Export vor Löschung, Fehlerfall) sowie der Produktkatalog: Namenssuche (Mehrzahl, Umlaute, „Ei“ gegen „Eis“), Umrechnung, Pflicht und Fehlertexte bei Rezepten und Artikeln, Bestandsschutz, Migration alter Notizen, Export und Import der Felder `amount`, `unit` und `note` sowie Gruppierung und Zusammenzählen in der Einkaufsliste.

**Katalog in den Tests:** `test_api.py` ersetzt `supermarkt.PATH` durch `tests/supermarkt_test.json`, einen kleinen festen Katalog. Erweiterungen der echten `app/supermarkt.json` ändern die Testergebnisse dadurch nicht. Namen, die ein Test verwendet, müssen in dieser Testdatei stehen. Ein neues Produkt für einen Test gehört in `supermarkt_test.json`, nicht in den echten Katalog.

Neue Tests:

- Als Funktion `test_<was>()` in dieselbe Datei. Sie wird automatisch ausgeführt.
- Daten selbst anlegen und eindeutig benennen. Die gemeinsame Veranstaltung wird von vielen Tests benutzt, was ein Test dort anlegt, sieht der nächste.
- Für Fälle mit eigener Veranstaltung `create_event` und `new_token` aus `app.db` verwenden (siehe Beispiele in den Export-Tests).
- **Fehlerfälle mitprüfen:** 400, 401, 403. Besonders Nur-Lesen (schreibende Route mit Lese-Code muss 403 geben).

Was **nicht** getestet wird: das Frontend. Es gibt keine Browser-Tests. Änderungen am Frontend vor dem Veröffentlichen von Hand prüfen, **mit Bearbeiten- und mit Lese-Link**, hell und dunkel, schmal und breit.

## Lokal ausprobieren

    DB_PATH=./data/app.db CREATE_SECRET=geheim MAIL_MODE=log python3 -m app.main

Mit `MAIL_MODE=log` erscheinen die Links der neuen Veranstaltung im Terminal. Alternativ eine Veranstaltung über die Kommandozeile anlegen: `python3 -m app.cli new-event "Test" 2027-07-02 2027-07-04` (mit gleichem `DB_PATH`). Der Server läuft auf `http://localhost:8080`.

## Image und CI

Workflow: `.github/workflows/docker-publish.yml`.

| Auslöser | Ablauf |
|---|---|
| Push auf `main` | Tests, Multi-Arch-Image bauen (amd64, arm64), Push nach `ghcr.io/phil-bot/der-plan` mit Tags `edge` und `sha-…`. |
| Tag `vX.Y.Z` | Wie oben, dazu die Tags `X.Y.Z`, `X.Y` und `latest`, danach ein GitHub-Release mit Änderungsliste. |
| Tag mit Bindestrich (`v1.1.0-rc1`) | Vorabversion: Image mit Versions-Tag, aber **nicht** `latest`, Release als „Pre-release“. |
| Pull Request | Tests und Bau, **kein** Push. |
| `workflow_dispatch` | manuell |

Das Build-Argument `APP_VERSION` ist der Tag-Name bei Versions-Tags, sonst `dev`. Es wird zur Umgebungsvariablen im Image und ist unter `GET /api/version` und in der Fußzeile des Seitenmenüs zu sehen.

## Eine Version veröffentlichen

1. Sicherstellen, dass `main` grün ist und die [Dokumentation](#dokumentation-pflegen) zur Änderung passt.
2. Tag setzen und pushen:

       git tag v1.2.0
       git push origin v1.2.0

3. Die CI testet, baut und veröffentlicht das Image und legt das Release an.

Die **Release-Notes** erzeugt der Workflow aus den Commit-Betreffzeilen seit dem letzten Release:

| Betreff beginnt mit | Abschnitt |
|---|---|
| `neu:` oder `feat:` (auch `neu(bereich):`) | Neu |
| `fix:` oder `bugfix:` | Fixes |
| alles andere | Sonstiges |

Commit-Betreffzeilen sollten deshalb deutsch und lesbar sein, mit diesem Präfix, wenn die Änderung für Nutzer sichtbar ist. Bei Tags ohne Bindestrich wird mit dem letzten **normalen** Release verglichen, damit auch die Änderungen aus Vorabversionen in den Notes stehen.

## Dokumentation pflegen

Die Dokumentation wird **im selben Zug** wie die Änderung angepasst. Wer was ändert, ändert auch:

| Änderung | Anpassen |
|---|---|
| Sichtbares Verhalten (Funktion, Text, Ablauf) | passende Datei in [`docs/guide/`](../guide/) |
| Neue oder geänderte Umgebungsvariable, Docker, Proxy-Verhalten | [`docs/operations/`](../operations/), vor allem [Konfiguration](../operations/installation-and-configuration.md) |
| Neues Verhalten der Kommandozeile, Löschung, Fehlermeldungen des Servers | [Wartung und Kommandozeile](../operations/maintenance-and-cli.md) |
| Neue Route, geändertes Feld | [API](api.md) |
| Neue Tabelle oder Spalte, Export-Format | [Datenmodell](data-model.md) |
| Neue Datei oder Konvention im Frontend | [Frontend](frontend.md) |
| Neue Regel für Mitwirkende | `CLAUDE.md` |

`README.md` bleibt kurz (Überblick, Installation, Update, Tests, Verzeichnis der Dokumentation).

## Siehe auch

- [Architektur](architecture.md)
- [Frontend](frontend.md)
