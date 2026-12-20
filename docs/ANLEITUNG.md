# Anleitung

## Zugang (Magic-Link)

- Eine Veranstaltung wird mit Geheimwort, Name, E-Mail-Adresse und optionalem Zeitraum angelegt oder aus einer
  Exportdatei importiert. Die Mail enthält den Bearbeiten-Link und einen Nur-Lesen-Link.
- Der Link enthält einen zufälligen Token (`.../<Code>`, ältere Links mit `?t=<Code>` gelten weiter). Der Token bleibt in der Adresszeile.
- Es gibt keine Übersicht, Liste oder Suche von Veranstaltungen. Ohne Link gibt es keinen Zugang.
- Der Bearbeiten-Link wird nur als SHA-256-Hash gespeichert. Den Nur-Lesen-Link speichert die App zusätzlich im Klartext,
  damit er im Teilen-Dialog jederzeit wieder angezeigt werden kann.
- Die E-Mail-Adresse wird nur gespeichert, wenn man beim Anlegen „Adresse speichern“ ankreuzt. Sie dient allein dem Export
  vor der automatischen Löschung (siehe unten) und wird mit der Veranstaltung gelöscht. Sie lässt sich in den Einstellungen ändern oder entfernen.
- **Bearbeiten-Link:** volle Rechte. Wer ihn hat, kann alles ändern und einen neuen Nur-Lesen-Link erzeugen.
- **Nur-Lesen-Link:** zeigt alles, ändert aber nichts. Er hat kein Ablaufdatum und gilt, bis ein neuer Nur-Lesen-Link erstellt
  oder die Veranstaltung gelöscht wird. Es gibt immer höchstens einen aktiven Nur-Lesen-Link.
- Neue Veranstaltungen sind nur mit Geheimwort (CREATE_SECRET) möglich. Falsche Eingaben werden verzögert.
  MAX_EVENTS_PER_DAY begrenzt die Anzahl pro Tag.

### E-Mail-Versand

Die App braucht einen SMTP-Server. Ohne SMTP_HOST ist das Anlegen neuer Veranstaltungen deaktiviert.
Für Port 587 wird STARTTLS verwendet, für Port 465 SSL. Zum Testen gibt es `MAIL_MODE=log`: Dann stehen die Links
im Klartext in den Logs. Nur für Tests verwenden.

## Teilen

Das Logo oben links öffnet das Seitenmenü. Bei der geöffneten Veranstaltung steht dort die Schaltfläche **Teilen**.
Sie öffnet einen Dialog, in dem die Links einfach untereinander stehen:

- **Bearbeiten-Link** (nur mit Bearbeiten-Berechtigung): der Link der aktuellen Sitzung.
- **Lese-Link:** dauerhaft sichtbar, auch für Nur-Lesende (dort ist es ihr eigener Link).
- **Neuen Lese-Link erstellen** (nur Bearbeiten-Berechtigte): Der bisherige Lese-Link ist danach ungültig, auch der aus der
  ursprünglichen Mail.

Jeder Link hat einen Kopieren-Knopf. Auf Geräten mit Teilen-Funktion gibt es zusätzlich „Teilen …“.
Ohne sichere Verbindung (http im Heimnetz) kann der Browser nicht automatisch kopieren. Dann ist der Link markiert, und man kopiert ihn selbst.

Die Zugangslinks sind damit nicht mehr nur per Mail erreichbar. Den Bearbeiten-Link sollte deshalb nur bekommen, wer mitplanen darf.

## Aktualisierung

- Einkaufsliste und Listen fragen alle 3 Sekunden nach Änderungen und laden nur dann neu.
- Alle anderen Ansichten laden beim Öffnen und beim Zurückkehren zur App.
- Solange jemand tippt oder ein Dialog offen ist, wird nichts ersetzt.

## Export und Import

Unter Einstellungen stehen Export und Import gemeinsam in einer Karte.

- **Export** (auch mit Lese-Link): JSON-Datei mit allen Angaben der Veranstaltung.
  Die Datei enthält **keine Zugangslinks und keine E-Mail-Adresse**.
- **Import in diese Veranstaltung** (mit Bearbeiten-Link): ersetzt alle Daten dieser Veranstaltung.
  Keine Mail nötig. Vorher exportieren, das lässt sich nicht rückgängig machen.
- **Import als neue Veranstaltung** (Startseite): Geheimwort und E-Mail-Adresse nötig, die Links gehen per Mail.
- Ein Import ist alles oder nichts: Bei Fehlern (z. B. Datum außerhalb des Zeitraums) wird nichts geändert,
  und die Meldung nennt die Stelle.

## Veranstaltung löschen

Unter Einstellungen. Löscht Daten und Zugangslinks endgültig.

### Automatische Löschung

- Eine Veranstaltung wird gelöscht, wenn sie **ein Jahr lang nicht aufgerufen** wurde.
- Als Aufruf zählt jeder Zugriff mit einem gültigen Link, auch mit dem Lese-Link. Auch ein geöffneter Tab mit Einkaufsliste oder Listen zählt. Gespeichert wird der Tag des letzten Aufrufs (höchstens ein Schreibzugriff pro Tag).
- Unter Einstellungen steht der Tag des letzten Aufrufs, das Löschdatum und die Restzeit in Tagen. Eine Verlängerung ist nicht
  nötig: Jeder Aufruf setzt die Frist auf ein Jahr zurück.
- **Export vor der Löschung:** Ist eine E-Mail-Adresse hinterlegt (beim Anlegen „Adresse speichern“ oder später unter
  Einstellungen), geht vor der Löschung ein JSON-Export als Anhang an sie. Die Löschung erfolgt erst, wenn die Mail gesendet
  werden konnte. Sonst versucht der Server es beim nächsten Lauf erneut. Ohne Adresse wird ohne Mail gelöscht.
- Der Server prüft beim Start und danach alle 6 Stunden. Die Löschung ist endgültig, es gibt keine Warnmail und keinen Papierkorb.
- Beim Update starten bestehende Veranstaltungen mit dem Update-Tag als letztem Aufruf. Es wird nichts sofort gelöscht.
  Bestehende Veranstaltungen haben keine gespeicherte Adresse. Sie lässt sich unter Einstellungen nachtragen.
- Lese-Links aus älteren Versionen (nur als Hash gespeichert) können nicht angezeigt werden. Im Teilen-Dialog erstellt man einen neuen.

## Teilnehmer

Jeder Teilnehmer hat einen **Faktor** (Standard 1, z. B. Kind 0,5 oder Familie 2,5). Er zählt bei Kosten und Zutatenmengen.

Es gibt genau eine Liste: **Teilnehmer** (Personen oder Familien). Sie wird unter „Teilnehmer & Anwesenheit“
gepflegt (Name und optionale Gruppe, direkt bearbeitbar) und überall verwendet: Kosten, Essen (wer kocht),
Wünsche und Packlisten (wer bringt es mit) und Anwesenheit.

## Anwesenheit

- Kalender: Teilnehmer untereinander, Tage nebeneinander. Ein Tippen auf ein Feld schaltet den Tag um.
- Die Unterzeile zeigt, wie viele Personen an jedem Tag anwesend sind.
- Es werden nur die Tage des Zeitraums der Veranstaltung angezeigt.
- Ankunft (Uhr vorn, erster Tag) und Abreise (Uhr hinten, letzter Tag) lassen sich mit Uhrzeit eintragen. Sie bestimmen, bei welchen Mahlzeiten jemand mitgezählt wird (siehe Rezepte). Die Kosten rechnen weiter mit Anwesenheitstagen.

## Essen

- Kalender: Tage untereinander, Mahlzeiten nebeneinander.
- Ein Tipp auf ein Feld oder Gericht öffnet den Dialog: Rezept (oder freier Name), Koch und Notizen.
- Links und Zutaten pflegt man im Rezept. Zutaten stehen in der Einkaufsliste.
- Weitere Artikel trägt man direkt in die Einkaufsliste ein.

### Rezepte

- Unter „Essen“ legt man Rezepte an: Name, Personenzahl, Zutaten (Menge, Einheit, Name), Link, Beschreibung.
- Beim Gericht wählt man ein Rezept. Es lässt sich beliebig oft verwenden.
- Menge = Zutatenmenge × Summe der Faktoren der Mitessenden der Mahlzeit ÷ Personenzahl des Rezepts.
- Mitessende sind die Anwesenden des Tages. Wer bis einschließlich zur Uhrzeit der Mahlzeit angekommen ist, isst mit. Wer zu dieser Uhrzeit oder davor abreist, nicht mehr. Ohne eingetragene Uhrzeit ist jemand den ganzen Tag dabei.
- Standardzeiten: Morgens 08:00, Mittags 12:30, Kuchen 15:30, Abends 18:30. Sie lassen sich in den Einstellungen unter „Zeiten der Mahlzeiten“ je Veranstaltung ändern („Standard“ setzt sie zurück). Die Zeiten sind Teil des Exports.
- Ist zu einer Mahlzeit niemand da, wird dafür nichts eingekauft.
- Ohne eingetragene Anwesenheit werden keine Mengen angezeigt.
- In der Einkaufsliste werden gleiche Zutaten (Name und Einheit) zusammengezählt. Steigt die Menge, wird der Haken entfernt.

## Mehrere Veranstaltungen im Browser

- Jede geöffnete Veranstaltung merkt sich der Browser (nur lokal, der Server erfährt davon nichts).
- Das Logo oben links öffnet das Seitenmenü mit der Liste „Meine Veranstaltungen“, die zuletzt geöffnete steht oben. Ein Tipp wechselt, das Papierkorb-Symbol entfernt den Eintrag nach einer Rückfrage nur aus der Liste.
- Dort lässt sich auch ein Link oder Code einfügen und öffnen. Auf der Startseite steht dieselbe Liste.
- Wer Zugriff auf das Gerät hat, kann die gemerkten Veranstaltungen öffnen. Die Liste fragt den Server nicht ab, deshalb verlängert sie die Löschfrist nicht. Eine nicht mehr erreichbare Veranstaltung wird erst beim Öffnen als solche markiert.

## Seitenmenü und App

Das Seitenmenü (Logo oben links) enthält von oben nach unten:

- **App installieren:** ein Download-Symbol in der Kopfzeile des Menüs, links neben dem Schließen-Knopf. In Chrome, Edge und auf Android öffnet es den Installationsdialog des Browsers. Auf iPhone und iPad zeigt es eine kurze Anleitung („Teilen → Zum Home-Bildschirm“). Ist die App schon installiert oder bietet der Browser keine Installation an, fehlt das Symbol.
- **Meine Veranstaltungen** mit Teilen-Schaltfläche bei der geöffneten Veranstaltung, „+“ zum Anlegen einer neuen Veranstaltung (öffnet die Startseite) und dem Bereich „Veranstaltung öffnen“ zum Einfügen eines Links oder Codes.
- **App-Einstellungen** unten im Menü, nur für diesen Browser, als Schalter mit gleitender Markierung: Farbschema und Darstellung (System, Hell oder Dunkel). Das Logo übernimmt die Akzentfarbe des Farbschemas. Die Einstellungen der Veranstaltung (Name, Zeitraum, Mahlzeiten, Export, Löschung) stehen im Tab „Einstellungen“.
- **Fußzeile** mit Version, GitHub, Doku und Lizenz. Sie steht auch auf der Startseite im Menü.

Menü und Teilen-Dialog blenden weich ein und aus, außer das Gerät ist auf „Bewegung reduzieren“ eingestellt.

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
- Darunter stehen zwei getrennte Karten: **Packliste** (wer bringt was) und darunter **Wünsche** (ohne Person oder Gruppe).
  Eine Karte erscheint nur, wenn sie Einträge hat.
- Je Eintrag gibt es nur ein Stift-Symbol. Es öffnet das Bearbeiten (Text, Person, Speichern, Abbrechen, Löschen).
- Der Stift neben dem Listennamen benennt die Liste um. Dort steht auch „Liste löschen“. Die Einträge gehen dabei mit verloren.

Beim Update entfällt die alte Angabe „Von wem?“ bei Wünschen. Alte Packlisten-Einträge ohne Person werden Wünsche.

## Kosten

- Kategorien (z. B. „Haus und Verpflegung“, „Bier“) werden über das Plus oben rechts angelegt.
- Pro Kategorie wählt man die Teilnehmer durch Antippen der Namen. Die Auswahl gilt für alle Ausgaben dieser Kategorie.
- Ausgaben mit Zahler, Betrag und Datum.
- Die **Verteilung** pro Kategorie:
  - *Alle Ausgewählten teilen gleich*: auf alle angewählten Teilnehmer, gewichtet mit ihrem Faktor.
  - *Nach Anwesenheitstagen*: Gewicht ist Faktor × Anwesenheitstage. Wer länger bleibt, zahlt mehr.
- Eine Ausgabe, die nur einige Personen betrifft (z. B. nur ein Tag), bekommt eine eigene Kategorie
  oder man wählt in der Kategorie nur diese Personen an.
- Beträge werden in Cent gerechnet, Rest-Cent werden verteilt. Salden: gezahlt minus Anteile.
  Der Ausgleich nutzt möglichst wenige Überweisungen.
- Eine Kategorie ohne ausgewählte Teilnehmer verteilt nichts. Die App weist darauf hin.

## Datenbank-Migration

Beim Start werden Datenbanken aus Vorversionen automatisch umgebaut. Neue Spalten (z. B. die Zeiten der Mahlzeiten) werden ergänzt, bestehende Veranstaltungen behalten die Standardzeiten. Anwesenheitszeiträume werden zu einzelnen
Tagen, alte Wunsch-Arten werden aus der Person abgeleitet. Die Verteilung „Nur am Tag der Ausgabe“ entfällt. Betroffene
Kategorien werden auf „Alle Ausgewählten teilen gleich“ gesetzt. Ein Backup vor dem Update ist trotzdem empfohlen.

## Betrieb: Kommandozeile

    docker compose exec app python -m app.cli events
    docker compose exec app python -m app.cli token <id> write|read
    docker compose exec app python -m app.cli revoke <id>
    docker compose exec app python -m app.cli delete <id>

Die Ausgabe enthält Links. Nur im Terminal des Betreibers verwenden.

## Bekannte Grenzen

- Der Lese-Link lässt sich jederzeit in den Einstellungen wieder anzeigen oder ersetzen. Der Bearbeiten-Link wird nur als Hash
  gespeichert und lässt sich nicht wieder anzeigen. Wer ihn verloren hat, braucht den Betreiber (`token` auf der Kommandozeile)
  oder eine Exportdatei.
- Ohne Aufruf über ein Jahr wird eine Veranstaltung gelöscht. Wer sie behalten will, ruft sie vorher einmal auf.
- Keine Benutzerkonten. Wer einen Bearbeiten-Link hat, hat volle Rechte.
- Die Aktualisierung ist ein Abfragen im Abstand von 3 Sekunden, kein Echtzeit-Abgleich.


## Faktor/Personen, Zeiten, Zimmer, Fahrten

- **Faktor/Personen** gewichtet Kosten und Mengen. Für Betten und Autoplätze wird aufgerundet (2,5 = 3), 0 belegt nichts.
- **Ankunft und Abreise:** optional „ab“ und „bis“ je Tag. Kosten und Mengen rechnen weiter in ganzen Tagen.
- **Zimmeraufteilung:** Familien lassen sich auf mehrere Zimmer verteilen. Überbelegung wird markiert, nicht verhindert.
- **Fahrgemeinschaften:** „Freie Plätze“ zählt nur Mitfahrer. Autos lassen sich nicht überbuchen.
- **Fahrtkosten:** Der Fahrer ist Zahler. Je Fahrt wählbar: Insassen inklusive Fahrer (bei geteilten Familien anteilig)
  oder alle Teilnehmer. Die eigene Familie des Fahrers zählt als mitfahrend, soweit sie nicht in anderen Autos eingetragen ist.
- **Plätze vergeben:** „+“ in einem freien Feld antippen und Person wählen (je Tipp ein Platz). Ein belegtes Feld antippen gibt den Platz frei.
- **Fahrtkosten** stehen unter „Kosten“ in der Ausgabenliste und lassen sich dort ändern oder entfernen.
