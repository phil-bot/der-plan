# Export, Import und Löschung

Diese Funktionen stehen im Tab **Einstellungen** (Export und Import in einer Karte, Löschung in einer eigenen Karte) und auf der Startseite (neue Veranstaltung aus einer Datei).

## Export

Der Export erzeugt eine JSON-Datei mit allen Angaben der Veranstaltung: Name und Zeitraum, Zeiten der Mahlzeiten, Teilnehmer, Kosten (Kategorien und Ausgaben), Rezepte, Essensplan, Einkaufsliste samt Haken, Listen und Einträge, Anwesenheit samt Uhrzeiten, Zimmer und Fahrten.

- Der Export ist auch mit dem **Lese-Link** möglich.
- Die Datei enthält **keine Zugangslinks und keine E-Mail-Adresse**.
- Anwesenheiten und Essen außerhalb des Zeitraums (Altbestand) stehen nicht in der Datei.
- Der Dateiname lautet `der-plan-<Name>-<Datum>.json`.
- Bezüge zwischen den Daten sind über Namen angegeben (Teilnehmer, Kategorien, Listen, Rezepte). Man kann die Datei im Texteditor lesen.

## Import in diese Veranstaltung

Einstellungen, **Import in diese Veranstaltung** (mit Bearbeiten-Link):

- Der Import **ersetzt alle Daten** der Veranstaltung durch den Inhalt der Datei, auch Name, Zeitraum und Zeiten der Mahlzeiten. Das lässt sich nicht rückgängig machen. Vorher am besten exportieren.
- Zugangslinks und die hinterlegte Adresse bleiben unverändert. Es geht keine Mail raus.
- Vor dem Ersetzen kommt eine Rückfrage.

## Import als neue Veranstaltung

Auf der Startseite, **Aus Exportdatei importieren**: Geheimwort und E-Mail-Adresse sind nötig, die Links gehen per Mail (wie beim [Anlegen](access-and-sharing.md#veranstaltung-anlegen)).

## Regeln für beide Importe

- Ein Import ist **alles oder nichts**: Bei einem Fehler (zum Beispiel ein Datum außerhalb des Zeitraums oder doppelte Namen) wird nichts geändert, und die Meldung nennt die Stelle.
- Dateien bis 5 MB werden angenommen.
- Der Faktor eines Teilnehmers muss zwischen 0 und 9 in Schritten von 0,25 liegen, ein Betrag darf höchstens 1.000.000 € sein. Sonst wird die Datei abgelehnt.
- Zutaten und Artikel werden beim Import **nicht** gegen den [Produktkatalog](meals-and-shopping.md#katalog) geprüft. Einträge, die dort nicht stehen, bleiben erhalten und erscheinen in der Einkaufsliste unter „Nicht im Katalog“.
- Ältere Exportdateien lassen sich weiter importieren, zum Beispiel solche ohne Zeiten der Mahlzeiten. Sie bekommen dann die Standardzeiten.
- Dateien einer **neueren** Programmversion werden abgelehnt („Die Datei stammt von einer neueren Version von DER PLAN“). Dann zuerst DER PLAN aktualisieren.

## Veranstaltung löschen

Einstellungen, **Jetzt endgültig löschen**: Löscht alle Daten und Zugangslinks. Es gibt eine Rückfrage, aber keinen Papierkorb. Vorher exportieren, wenn die Daten noch gebraucht werden könnten.

## Automatische Löschung

- Eine Veranstaltung wird gelöscht, wenn sie **ein Jahr lang nicht aufgerufen** wurde.
- Als Aufruf zählt jeder Zugriff mit einem gültigen Link, auch mit dem Lese-Link. Auch ein geöffneter Tab mit Einkaufsliste oder Listen zählt, weil er alle 3 Sekunden beim Server nachfragt. Gespeichert wird der Tag des letzten Aufrufs.
- Die Einstellungen zeigen das Löschdatum. Eine Verlängerung ist nicht nötig: Jeder Aufruf setzt die Frist auf ein Jahr zurück.
- Die Liste „Meine Veranstaltungen“ im Browser verlängert die Frist **nicht**, weil sie den Server nicht abfragt.
- Es gibt **keine Warnmail** und keinen Papierkorb. Die Löschung ist endgültig.

### Export vor der Löschung

Ist eine E-Mail-Adresse hinterlegt, geht vor der Löschung ein JSON-Export als Anhang an sie. Die Adresse hinterlegt man beim Anlegen („Adresse speichern“) oder später unter Einstellungen, **Löschung**. Dort lässt sie sich auch ändern oder entfernen.

- Die Löschung erfolgt erst, wenn die Mail gesendet werden konnte. Sonst versucht der Server es beim nächsten Lauf erneut.
- Ohne Adresse wird ohne Mail gelöscht.
- Die Adresse wird mit der Veranstaltung gelöscht und dient nur diesem Zweck.
- Aus der Mail lässt sich über die Startseite („Aus Exportdatei importieren“) eine neue Veranstaltung anlegen.

Der Server prüft beim Start und danach alle 6 Stunden. Die Betreiber-Sicht steht unter [Wartung und Kommandozeile](../operations/maintenance-and-cli.md).

## Siehe auch

- [Zugang und Teilen](access-and-sharing.md)
- [Backup und Update](../operations/backup-and-update.md): Sicherung der gesamten Datenbank durch den Betreiber
