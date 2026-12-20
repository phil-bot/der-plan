# Zugang und Teilen

DER PLAN kennt keine Benutzerkonten. Der Zugang zu einer Veranstaltung ist ein Link mit einem zufälligen Code (Magic-Link). Wer den Link hat, hat Zugang.

## Die zwei Links

Jede Veranstaltung hat zwei Arten von Links:

| Link | Rechte |
|---|---|
| **Bearbeiten-Link** | Volle Rechte: alles ändern, Lese-Link erneuern, importieren, löschen. |
| **Lese-Link** | Alles ansehen, nichts ändern. Er hat kein Ablaufdatum. |

- Es gibt immer **höchstens einen aktiven Lese-Link**. Ein neuer Lese-Link macht den bisherigen ungültig, auch den aus der ursprünglichen Mail.
- Der Link hat die Form `https://<Adresse>/<Code>`. Ältere Links mit `?t=<Code>` funktionieren weiter.
- Es gibt keine Übersicht, Liste oder Suche von Veranstaltungen auf dem Server. Ohne Link gibt es keinen Zugang.
- Den Bearbeiten-Link sollte nur bekommen, wer mitplanen darf.

Der Server speichert den Bearbeiten-Link nur als Hash. Deshalb lässt er sich nicht wieder anzeigen. Wer ihn verloren hat, braucht den Betreiber ([Kommandozeile](../operations/maintenance-and-cli.md)) oder eine [Exportdatei](export-import-deletion.md).

## Veranstaltung anlegen

Die Startseite (Adresse der App ohne Code) bietet zwei Formulare:

**Neue Veranstaltung**

| Feld | Bedeutung |
|---|---|
| Geheimwort | Das `CREATE_SECRET` des Betreibers. Ohne Geheimwort kann niemand anlegen. Falsche Eingaben werden verzögert. |
| Name | Name der Veranstaltung (bis 120 Zeichen). |
| E-Mail-Adresse | Hierhin gehen beide Links. Pflichtfeld. |
| Adresse speichern | Optional. Nur dann wird die Adresse gespeichert, für den [Export vor der automatischen Löschung](export-import-deletion.md#automatische-löschung). Ohne Haken wird sie nach dem Versand verworfen. |
| Von / Bis | Zeitraum. Beide angeben oder beide leer lassen. Wird „Von“ geändert, wandert „Bis“ mit, die Dauer bleibt gleich. |
| Teilnehmer und Listen übernehmen aus | Optional: Link einer bestehenden Veranstaltung (siehe unten). |

Nach dem Absenden kommt eine Mail mit Bearbeiten- und Lese-Link. Schlägt der Mailversand fehl, wird die Veranstaltung wieder entfernt und es erscheint eine Fehlermeldung. Es gilt ein Tageslimit (`MAX_EVENTS_PER_DAY`, siehe [Konfiguration](../operations/installation-and-configuration.md)).

**Aus Exportdatei importieren**: legt aus einer JSON-Datei eine neue Veranstaltung an. Geheimwort und E-Mail-Adresse sind nötig, die Links kommen per Mail. Details unter [Export, Import und Löschung](export-import-deletion.md).

### Vorlage übernehmen

Gibt man beim Anlegen den Link einer bestehenden Veranstaltung an (Bearbeiten- oder Lese-Link), werden daraus folgende Angaben kopiert:

- Teilnehmer mit Gruppe und Faktor
- Kostenkategorien samt Teilnehmer-Auswahl und Verteilung
- Rezepte mit Zutaten
- die Listen (nur die Namen und die Reihenfolge, **nicht** die Einträge)
- die Zeiten der Mahlzeiten

Alles andere bleibt leer: Ausgaben, Anwesenheit, Essensplan, Einkaufsliste, Zimmer und Fahrten. Ist der Link der Vorlage ungültig, wird nichts angelegt.

## Teilen-Dialog

Das Logo oben links öffnet das [Seitenmenü](app-and-menu.md). Bei der geöffneten Veranstaltung steht dort die Schaltfläche **Teilen**. Der Dialog zeigt:

- **Bearbeiten-Link** (nur mit Bearbeiten-Berechtigung): der Link der aktuellen Sitzung.
- **Lese-Link**: dauerhaft sichtbar, auch für Nur-Lesende (dort ist es ihr eigener Link).
- **Neuen Lese-Link erstellen** (nur Bearbeiten-Berechtigte): macht den bisherigen Lese-Link ungültig. Vorher kommt eine Rückfrage.

Jeder Link hat einen Kopieren-Knopf. Auf Geräten mit Teilen-Funktion gibt es zusätzlich „Teilen …“. Ohne sichere Verbindung (http, zum Beispiel im Heimnetz) kann der Browser nicht automatisch kopieren. Dann ist der Link markiert, und man kopiert ihn selbst.

Lese-Links aus älteren Versionen wurden nur als Hash gespeichert und sind nicht mehr anzeigbar. Im Dialog steht dann ein Hinweis, und man erstellt einen neuen.

## Nur-Lesen-Ansicht

Mit dem Lese-Link sind alle Bedienelemente zum Ändern deaktiviert. Es bleiben nutzbar:

- Tabs und Unterreiter der Listen wechseln und der Filter „Wer bringt es mit?“
- Gerichte im Essensplan ansehen (der Dialog ist schreibgeschützt)
- Teilen-Dialog öffnen und Links kopieren
- Export (Einstellungen)

## Fehlermeldung „Zugang nicht möglich“

Diese Seite erscheint, wenn der Code nicht (mehr) gültig ist, zum Beispiel weil der Lese-Link ersetzt oder die Veranstaltung gelöscht wurde. Auch ein abgeschnittener Link führt dorthin. Den Link vollständig öffnen, inklusive aller Zeichen am Ende.

## Siehe auch

- [Export, Import und Löschung](export-import-deletion.md)
- [Seitenmenü und App](app-and-menu.md)
