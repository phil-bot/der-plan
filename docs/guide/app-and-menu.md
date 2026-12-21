# Seitenmenü und App

## Seitenmenü

Das Logo oben links öffnet das Seitenmenü. Es enthält von oben nach unten:

- **App installieren:** Eine Schaltfläche direkt unter der Kopfzeile des Menüs. In Chrome, Edge und auf Android öffnet sie den Installationsdialog des Browsers. Auf iPhone und iPad zeigt sie eine kurze Anleitung („Teilen → Zum Home-Bildschirm“). Ist die App schon installiert oder bietet der Browser keine Installation an, fehlt die Schaltfläche.
- **Meine Veranstaltungen:** die Liste der in diesem Browser gemerkten Veranstaltungen, dazu bei der geöffneten Veranstaltung die Schaltfläche **Teilen**, ein „+“ zum Anlegen einer neuen Veranstaltung (öffnet die Startseite) und der Bereich **Veranstaltung öffnen** zum Einfügen eines Links oder Codes.
- **App-Einstellungen:** gelten nur für diesen Browser und sind als Schalter mit gleitender Markierung ausgeführt:
  - **Farbschema:** Standard, Meer, Beere oder Sonne. Das Logo übernimmt die Akzentfarbe.
  - **Darstellung:** System, Hell oder Dunkel.
- **Fußzeile:** Version, GitHub, Doku und Lizenz. Sie steht auch auf der Startseite im Menü.

Die Einstellungen **der Veranstaltung** (Name, Zeitraum, Zeiten der Mahlzeiten, Export, Löschung) stehen dagegen im Tab „Einstellungen“.

Menü und Teilen-Dialog blenden weich ein und aus, außer das Gerät ist auf „Bewegung reduzieren“ eingestellt.

## Mehrere Veranstaltungen im Browser

- Jede geöffnete Veranstaltung merkt sich der Browser, **nur lokal**. Der Server erfährt davon nichts.
- Die zuletzt geöffnete steht oben. Ein Tipp wechselt, das Papierkorb-Symbol entfernt den Eintrag nach einer Rückfrage nur aus der Liste. Die Veranstaltung selbst bleibt unberührt.
- Dort lässt sich auch ein Link oder Code einfügen und öffnen. Auf der Startseite steht dieselbe Liste.
- Wer Zugriff auf das Gerät hat, kann die gemerkten Veranstaltungen öffnen. Auf fremden Geräten die Einträge daher wieder entfernen.
- Die Liste fragt den Server nicht ab und verlängert deshalb die [Löschfrist](export-import-deletion.md#automatische-löschung) nicht. Eine nicht mehr erreichbare Veranstaltung wird erst beim Öffnen als solche markiert.

## Aktualisierung

- **Einkauf** und **Listen** fragen alle 3 Sekunden nach Änderungen und laden nur dann neu. So sieht man Haken anderer Personen ohne Neuladen.
- Alle anderen Ansichten laden beim Öffnen und beim Zurückkehren zur App (Tab oder Fenster wieder aktiv).
- Der Tab **Einstellungen** lädt nie automatisch neu, damit eine gewählte Importdatei nicht verloren geht.
- Solange jemand tippt, ein Dialog offen ist oder ungespeicherte Eingaben existieren, wird nichts ersetzt.
- Das ist ein Abfragen im Abstand von 3 Sekunden, kein Echtzeit-Abgleich.

## Installierbare App (PWA)

DER PLAN lässt sich wie eine App auf dem Startbildschirm oder Desktop installieren. Online lädt die App die Oberfläche immer in der aktuellen Fassung vom Server. Eine Kopie wird nur als Rückfall für den Offline-Fall zwischengespeichert, **Daten werden nie zwischengespeichert**. Ohne Verbindung zum Server zeigt die App deshalb keine Veranstaltungsdaten. Nach einem Update der Software erscheint die neue Oberfläche beim nächsten Laden.

## Siehe auch

- [Zugang und Teilen](access-and-sharing.md)
- [Export, Import und Löschung](export-import-deletion.md)
