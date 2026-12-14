# DER PLAN: selbst gehostete Web-App

[![Docker Image](https://github.com/phil-bot/der-plan/actions/workflows/docker-publish.yml/badge.svg)](https://github.com/phil-bot/der-plan/actions/workflows/docker-publish.yml)

Planung für eine Veranstaltung: Kosten, Einkauf, Essensplan, Wünsche und Packlisten, Teilnehmer und Anwesenheit.
Läuft als Docker-Container mit SQLite. Keine Laufzeit-Abhängigkeiten (nur Python-Standardbibliothek).
Responsiv für Handy und Desktop, installierbar als App (PWA).

## Start

Das fertige Image liegt bei ghcr.io (Plattformen `linux/amd64` und `linux/arm64`):

    ghcr.io/phil-bot/der-plan:latest

Installation mit dem fertigen Image:

    mkdir der-plan && cd der-plan
    curl -O https://raw.githubusercontent.com/phil-bot/der-plan/main/docker-compose.yml
    curl -o .env https://raw.githubusercontent.com/phil-bot/der-plan/main/.env.example
    # .env bearbeiten: BASE_URL, CREATE_SECRET und SMTP-Daten setzen
    docker compose up -d

Update auf die neueste Version:

    docker compose pull && docker compose up -d

Verfügbare Tags: `latest` (aktueller Stand von `main`), Versionen wie `1.0.0` und `1.0` (aus Git-Tags `v1.0.0`)
sowie `sha-<Commit>`. Wer feste Versionen möchte, trägt in der `docker-compose.yml` z. B. `ghcr.io/phil-bot/der-plan:1.0.0` ein.

Lokal bauen statt das Image zu laden:

    cp .env.example .env     # BASE_URL, CREATE_SECRET und SMTP-Daten setzen
    docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build

Beim ersten Start ist die Datenbank leer. Eine Veranstaltung legt man auf der Startseite an
(Geheimwort, Name, E-Mail-Adresse) oder importiert eine Exportdatei. Die Datenbank liegt im Docker-Volume `der-plan-data`.

## Zugang (Magic-Link)

- Eine Veranstaltung wird mit Geheimwort, Name, E-Mail-Adresse und optionalem Zeitraum angelegt oder aus einer
  Exportdatei importiert. Die Mail enthält den Bearbeiten-Link und einen Nur-Lesen-Link.
- Der Link enthält einen zufälligen Token (`?t=...`). Der Token bleibt in der Adresszeile.
- Es gibt keine Übersicht, Liste oder Suche von Veranstaltungen. Ohne Link gibt es keinen Zugang.
- Gespeichert wird nur der SHA-256-Hash des Tokens. Die E-Mail-Adresse wird nach dem Versand nicht gespeichert.
- **Bearbeiten-Link:** volle Rechte. Wer ihn hat, kann alles ändern und im Teilen-Menü weitere Links erzeugen.
- **Nur-Lesen-Link:** zeigt alles, ändert aber nichts. Es gibt immer höchstens einen aktiven Nur-Lesen-Link.
- Neue Veranstaltungen sind nur mit Geheimwort (CREATE_SECRET) möglich. Falsche Eingaben werden verzögert.
  MAX_EVENTS_PER_DAY begrenzt die Anzahl pro Tag.

### E-Mail-Versand

Die App braucht einen SMTP-Server. Ohne SMTP_HOST ist das Anlegen neuer Veranstaltungen deaktiviert.
Für Port 587 wird STARTTLS verwendet, für Port 465 SSL. Zum Testen gibt es `MAIL_MODE=log`: Dann stehen die Links
im Klartext in den Logs. Nur für Tests verwenden.

## Teilen

Im Kopf der App und unter Einstellungen gibt es das Menü **Teilen**:

- **Bearbeiten-Link anzeigen** (bzw. **Lese-Link anzeigen** für Nur-Lesende): zeigt den Link der aktuellen Sitzung in einem Dialog.
- **Nur-Lesen-Link erstellen** (nur Bearbeiten-Berechtigte): erzeugt einen neuen Nur-Lesen-Link. Der bisherige
  Nur-Lesen-Link ist danach ungültig, auch der aus der ursprünglichen Mail.

Der Dialog hat einen Kopieren-Knopf. Auf Geräten mit Teilen-Funktion gibt es zusätzlich „Teilen …“.
Ohne sichere Verbindung (http im Heimnetz) kann der Browser nicht automatisch kopieren. Dann ist der Link markiert, und man kopiert ihn selbst.

Die Zugangslinks sind damit nicht mehr nur per Mail erreichbar. Den Bearbeiten-Link sollte deshalb nur bekommen, wer mitplanen darf.

## Aktualisierung

Die Ansicht lädt sich alle 20 Sekunden neu, beim Zurückkehren in den Tab und beim Fokus auf das Fenster.
Eine Ansicht wird nicht ersetzt, solange jemand etwas eintippt, ein Menü offen ist oder ein Dialog offen ist.

## Export und Import

- **Export** (Einstellungen, auch mit Lese-Link): JSON-Datei mit allen Angaben der Veranstaltung.
  Die Datei enthält **keine Zugangslinks und keine E-Mail-Adresse**.
- **Import in diese Veranstaltung** (Einstellungen, mit Bearbeiten-Link): ersetzt alle Daten dieser Veranstaltung.
  Keine Mail nötig. Vorher exportieren, das lässt sich nicht rückgängig machen.
- **Import als neue Veranstaltung** (Startseite): Geheimwort und E-Mail-Adresse nötig, die Links gehen per Mail.
- Ein Import ist alles oder nichts: Bei Fehlern (z. B. Datum außerhalb des Zeitraums) wird nichts geändert,
  und die Meldung nennt die Stelle.

## Veranstaltung löschen

Unter Einstellungen. Löscht Daten und Zugangslinks endgültig.

### Automatische Löschung

- Eine Veranstaltung wird **zwei Jahre nach ihrem letzten Tag** automatisch gelöscht.
  Letzter Tag ist das Bis-Datum. Ohne Bis-Datum gilt das Anlegedatum.
- Unter Einstellungen steht das Löschdatum und die Restzeit in Tagen.
- „Um 2 Jahre verlängern“ (nur mit Bearbeiten-Link) schiebt das Datum um zwei Jahre ab heute oder ab dem bisherigen
  Löschdatum, je nachdem, was später liegt.
- Der Server prüft beim Start und danach alle 6 Stunden. Die Löschung ist endgültig, es gibt keine Warnmail und keinen Papierkorb.
- Wer eine Veranstaltung länger braucht, sollte rechtzeitig eine Exportdatei sichern.

## Teilnehmer

Es gibt genau eine Liste: **Teilnehmer** (Personen oder Familien). Sie wird unter „Teilnehmer & Anwesenheit“
gepflegt (Name und optionale Gruppe, direkt bearbeitbar) und überall verwendet: Kosten, Essen (wer kocht),
Wünsche und Packlisten (wer bringt es mit) und Anwesenheit.

## Anwesenheit

- Kalender: Teilnehmer untereinander, Tage nebeneinander. Ein Tippen auf ein Feld schaltet den Tag um.
- Die Unterzeile zeigt, wie viele Personen an jedem Tag anwesend sind.
- Es werden nur die Tage des Zeitraums der Veranstaltung angezeigt.

## Essen

- Kalender: Tage untereinander, Mahlzeiten (Morgens, Mittags, Kuchen, Abends) nebeneinander.
- Ein Gericht hat Beschreibung, optionalen Link (https://) und einen Koch aus der Teilnehmerliste.
- Tippt man ein Gericht an, erscheinen Details und die **Einkaufsliste für dieses Gericht**.
- Tag, Mahlzeit, Koch, „Speichern“ und „Gericht löschen“ stehen in einer Zeile (bricht auf kleinen Bildschirmen um).
- Artikel werden wie in der Einkaufsliste bearbeitet: Stift-Symbol öffnet das Bearbeiten, dort auch „Löschen“.
- Diese Artikel stehen auch in der großen Einkaufsliste, dort mit dem Hinweis „aus Essen“.
  Abhaken gilt in beiden Listen, weil es derselbe Eintrag ist.
- Die große Einkaufsliste enthält zusätzlich allgemeine Artikel ohne Herkunft.
- Je Artikel gibt es nur ein Stift-Symbol. Es öffnet das Bearbeiten (Name, Notiz, Speichern, Abbrechen, Löschen).

## Listen

Der Tab heißt „Listen“. Standard sind Mitbringsel, Wünsche und Spiele.

- Jede Liste ist ein **Unterreiter**. Es wird immer nur eine Liste angezeigt. Die Zahl in Klammern ist die Anzahl der Einträge.
- Mit dem Plus neben den Unterreitern wird eine neue Liste angelegt.
- Der Filter „Wer bringt es mit?“ steht rechts in der Leiste. Gewählt, zeigt er nur die Packliste dieser Person.
  Wünsche bleiben für alle sichtbar, weil jeder einen Wunsch erfüllen kann.

Die Art eines Eintrags ergibt sich aus der Person:

- **Mit „Wer bringt es mit?“** steht der Eintrag auf der **Packliste** und bekommt einen Haken.
- **Ohne Person** ist es ein **Wunsch**. Er hat nur den Text, keinen Haken.
- Den Status ändert man im Bearbeiten-Formular über „Wer bringt es mit?“. Eigene Menüs für „Wunsch erfüllen“ oder
  „Zu Wünschen verschieben“ gibt es nicht mehr.

Bedienung:

- Oben in der Liste steht immer das Formular „Text“ und „Wer bringt es mit?“ zum Hinzufügen. Ist im Filter eine Person gewählt,
  ist sie vorausgewählt.
- Je Eintrag gibt es nur ein Stift-Symbol. Es öffnet das Bearbeiten (Text, Person, Speichern, Abbrechen, Löschen).
- Der Stift neben dem Listennamen benennt die Liste um. Dort steht auch „Liste löschen“. Die Einträge gehen dabei mit verloren.

Beim Update entfällt die alte Angabe „Von wem?“ bei Wünschen. Alte Packlisten-Einträge ohne Person werden Wünsche.

## Kosten

- Kategorien (z. B. „Haus und Verpflegung“, „Bier“) werden über das Plus oben rechts angelegt.
- Pro Kategorie wählt man die Teilnehmer durch Antippen der Namen. Die Auswahl gilt für alle Ausgaben dieser Kategorie.
- Ausgaben mit Zahler, Betrag und Datum.
- Die **Verteilung** pro Kategorie:
  - *Alle Ausgewählten teilen gleich*: gleichmäßig auf alle angewählten Teilnehmer.
  - *Nach Anwesenheitstagen*: Jeder zahlt pro Anwesenheitstag denselben Anteil. Wer länger bleibt, zahlt mehr.
- Eine Ausgabe, die nur einige Personen betrifft (z. B. nur ein Tag), bekommt eine eigene Kategorie
  oder man wählt in der Kategorie nur diese Personen an.
- Beträge werden in Cent gerechnet, Rest-Cent werden verteilt. Salden: gezahlt minus Anteile.
  Der Ausgleich nutzt möglichst wenige Überweisungen.
- Eine Kategorie ohne ausgewählte Teilnehmer verteilt nichts. Die App weist darauf hin.

## Datenbank-Migration

Beim Start werden Datenbanken aus Vorversionen automatisch umgebaut. Anwesenheitszeiträume werden zu einzelnen
Tagen, alte Wunsch-Arten werden aus der Person abgeleitet. Die Verteilung „Nur am Tag der Ausgabe“ entfällt. Betroffene
Kategorien werden auf „Alle Ausgewählten teilen gleich“ gesetzt. Ein Backup vor dem Update ist trotzdem empfohlen.

## Betrieb: Kommandozeile

    docker compose exec app python -m app.cli events
    docker compose exec app python -m app.cli token <id> write|read
    docker compose exec app python -m app.cli revoke <id>
    docker compose exec app python -m app.cli delete <id>

Die Ausgabe enthält Links. Nur im Terminal des Betreibers verwenden.

## Bekannte Grenzen

- Ein Link, der verloren geht, lässt sich über das Teilen-Menü mit dem Bearbeiten-Link ersetzen (Nur-Lesen) oder
  über die Kommandozeile (`token`). Wer den Bearbeiten-Link verloren hat, braucht den Betreiber oder eine Exportdatei.
- Keine Benutzerkonten. Wer einen Bearbeiten-Link hat, hat volle Rechte.
- Die Aktualisierung ist ein Abfragen im Abstand von 20 Sekunden, kein Echtzeit-Abgleich.

## Tests

    python3 tests/test_costs.py   # Kostenlogik
    python3 tests/test_api.py     # API: Zugang, Teilen, Kosten, Anwesenheit, Essen, Listen, Export/Import, Löschen, Aufbewahrung

## Lizenz

MIT, siehe [LICENSE](LICENSE).
