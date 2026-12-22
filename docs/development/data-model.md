# Datenmodell

Die Datenbank ist eine SQLite-Datei (`DB_PATH`, im Container `/data/app.db`). Das Schema steht als `SCHEMA` in `app/db.py` und wird bei jedem Start mit `CREATE TABLE IF NOT EXISTS` eingespielt, danach ergänzt `add_missing_columns` fehlende Spalten. `PRAGMA foreign_keys = ON` ist gesetzt, Löschungen laufen also über die Fremdschlüssel.

Jede Tabelle (außer `events` und `recipe_items`) trägt eine `event_id`. Jede Abfrage filtert darauf. Das ist die Mandantentrennung.

## Übersicht

    events ─┬─ access_tokens
            ├─ participants ─┬─ presence
            │                ├─ room_members ── rooms
            │                ├─ ride_members ── rides (driver_id)
            │                ├─ expenses (payer_id)
            │                ├─ meals (cook_id)
            │                └─ wishes (participant_id)
            ├─ cost_categories ── expenses
            ├─ recipes ─┬─ recipe_items
            │           └─ meals (recipe_id)
            ├─ meals ── shopping_items (meal_id)
            ├─ shopping_items (ohne meal_id: freie Artikel)
            ├─ shopping_checks
            └─ wish_lists ── wishes

## Tabellen

### events

| Spalte | Typ | Bedeutung |
|---|---|---|
| `id` | INTEGER PK | |
| `name` | TEXT | Name der Veranstaltung. |
| `date_from`, `date_to` | TEXT | `JJJJ-MM-TT` oder leer. Beide gesetzt oder beide leer. |
| `created_at` | TEXT | Zeitpunkt der Anlage. |
| `last_access` | TEXT | Tag des letzten Aufrufs (`JJJJ-MM-TT`), Grundlage der automatischen Löschung. |
| `contact_email` | TEXT | Leer oder die Adresse für den Export vor der Löschung. |
| `meal_times` | TEXT | JSON `{"morgens": "08:00", …}`. **Leer bedeutet Standardzeiten** (`DEFAULT_MEAL_TIMES`). |

### access_tokens

| Spalte | Bedeutung |
|---|---|
| `role` | `write` oder `read`. |
| `token_hash` | SHA-256 des Codes, eindeutig. |
| `token_plain` | Klartext **nur für Lese-Links** (leer bei Bearbeiten-Links und bei Links aus älteren Versionen). |
| `revoked` | `1`: gesperrt. Gesperrte Codes werden nicht aufgelöst. |

Es gibt höchstens einen aktiven Lese-Code je Veranstaltung (ein neuer sperrt die alten). Von Bearbeiten-Codes kann es mehrere geben, etwa durch die Kommandozeile.

### participants

`name` (eindeutig je Veranstaltung), `group_name` (leer oder Gruppenname), `factor` (REAL, Standard 1, siehe [Faktor](../guide/participants-and-attendance.md#faktorpersonen)). Gültig sind 0 bis 9 in Schritten von 0,25.

### cost_categories und expenses

`cost_categories`: `name` (eindeutig je Veranstaltung), `participant_ids` (**JSON-Liste von Teilnehmer-IDs als Text**, kein Fremdschlüssel), `presence_mode` (`none` oder `presence_days`).

`expenses`: `category_id`, `payer_id`, `description`, `amount_cents` (Ganzzahl ≥ 0), `incurred_on` (Tag).

Die Teilnehmerliste einer Kategorie ist als JSON gespeichert. Beim Entfernen eines Teilnehmers bereinigt die API die Listen von Hand.

### recipes, recipe_items, shopping_checks

- `recipes`: `name` (eindeutig), `persons` (REAL > 0, „für wie viele Personen“), `link`, `details` (Markdown-Text).
- `recipe_items`: `amount` (REAL, kann NULL sein), `unit`, `name` (Schreibweise des Katalogs), `note` (Notiz zur Zutat, zum Beispiel „gesiebt“).
- `shopping_checks`: gemerkte Haken für Rezept-Zutaten. `key` ist `<Katalogname klein geschrieben>|<Einheit>`, die Einheit steht dabei schon nach der Umrechnung auf die Einheit des Katalogs, `amount` die Menge, bei der der Haken gesetzt wurde. Steigt die benötigte Menge später, gilt der Haken nicht mehr.

### meals und shopping_items

- `meals`: `day`, `slot` (`morgens`, `mittags`, `abends`, `kuchen`), `description`, `details` (Notizen), `link` (veraltet: wird beim Start in `details` verschoben und bleibt leer), `cook_id`, `cook_group`, `recipe_id`.
- `shopping_items`: freie Einkaufsartikel (`meal_id` NULL) und Artikel an einem Gericht (`meal_id` gesetzt, entfallen mit dem Gericht). Felder: `name` (Schreibweise des Katalogs), `amount` (REAL, kann NULL sein), `unit` (leer, wenn keine Menge), `note`, `checked`. Die Zutaten aus Rezepten stehen **nicht** in dieser Tabelle, sie werden bei jeder Abfrage berechnet (`shopping_ingredients`).

### wish_lists und wishes

`wish_lists`: `name` (eindeutig), `position`. `wishes`: `list_id`, `kind` (`bring` oder `wish`), `text`, `participant_id`, `group_name`, `done`.

Die Art ergibt sich aus der Person: **Mit** `participant_id` oder `group_name` ist es `bring` (Packliste), sonst `wish`. Die API setzt `kind` bei jedem Schreiben neu, ein vom Client gesendeter Wert zählt nicht. Beim Wechsel zum Wunsch wird `done` zurückgesetzt.

### presence

`participant_id`, `day`, `time_from`, `time_to` (jeweils `HH:MM` oder leer). Eindeutig je Person und Tag.

Hinweis: `time_from` und `time_to` stehen **nicht** im `CREATE TABLE`, sondern kommen nur über `add_missing_columns` dazu, auch bei neuen Datenbanken. Wer die Tabelle ändert, muss beide Stellen beachten.

### rooms, room_members, rides, ride_members

- `rooms`: `name`, `beds`. `room_members`: `room_id`, `participant_id`, `persons` (belegte Betten, eindeutig je Zimmer und Person).
- `rides`: `driver_id`, `direction` (`hin` oder `rueck`), `origin`, `time` (freier Text), `seats` (Plätze für Mitfahrer, ohne Fahrer), `amount_cents` (0 = keine Fahrtkosten), `split` (`riders` oder `all`).
- `ride_members`: `ride_id`, `participant_id`, `persons` (eindeutig je Fahrt und Person).

## Löschverhalten

| Wenn gelöscht wird … | passiert |
|---|---|
| Veranstaltung | alles Zugehörige wird gelöscht (`ON DELETE CASCADE`), einschließlich der Zugangscodes. |
| Teilnehmer | Anwesenheit, Zimmer- und Fahrtplätze, Ausgaben als Zahler und Fahrten als Fahrer werden mit gelöscht. Bei Gerichten (`cook_id`) und Wünschen (`participant_id`) wird die Zuordnung auf NULL gesetzt. **Die API verbietet das Löschen**, solange der Teilnehmer Ausgaben oder Fahrten mit Kosten hat. |
| Kostenkategorie | Ausgaben der Kategorie werden mit gelöscht, **die API verbietet es aber**, solange es Ausgaben gibt. |
| Rezept | `meals.recipe_id` wird NULL, die Gerichte bleiben. |
| Gericht | Zugehörige `shopping_items` (`meal_id`) werden mit gelöscht. |
| Liste | Die Wünsche der Liste werden mit gelöscht. |
| Zimmer, Fahrt | Die Belegungen werden mit gelöscht. |

## Migration

`connect()` in `app/db.py` macht bei jedem Start:

1. `SCHEMA` ausführen (nur fehlende Tabellen entstehen).
2. `add_missing_columns`: ergänzt `events.meal_times`, `participants.factor`, `presence.time_from`, `presence.time_to`, `meals.recipe_id`, `recipe_items.note`, `shopping_items.amount` und `shopping_items.unit`, falls sie fehlen.
3. Gerichtslinks in die Notizen verschieben (`meals.link` leeren).
4. `migrate_shopping_notes`: **einmalig**, nur wenn `shopping_items.amount` in dieser Verbindung neu angelegt wurde (`had_amount`), werden Notizen wie „500 g“ oder „6“ in `amount` und `unit` übernommen, sofern der Artikel im Katalog steht und die Einheit passt. Ist der Katalog nicht lesbar, bleiben die Notizen stehen, und die Migration läuft nicht erneut.

Regeln für Änderungen am Schema:

- Es gibt keine Pauschalregel: Ob und wie ein bestehendes Schema angepasst wird, hängt von der Aufgabe ab und wird vorher im Plan angesprochen (siehe `CLAUDE.md`). Neue Spalte: im `CREATE TABLE` eintragen **und** in `add_missing_columns` mit Standardwert, sonst fehlt sie in bestehenden Datenbanken. Eine Ausnahme ist die bereits beschriebene `presence`-Tabelle.
- Bestehende Veranstaltungen dürfen nach einem Update nichts verlieren und müssen mit Standardwerten weiterlaufen.
- Es gibt keine Versionstabelle und keine Rückwärts-Migration. Umbauten, die über „Spalte hinzufügen“ hinausgehen (Umbenennen, Löschen, Typwechsel), brauchen einen eigenen, sorgfältig getesteten Schritt in `connect()` und eine Notiz in [Backup und Update](../operations/backup-and-update.md#was-beim-start-mit-der-datenbank-passiert).
- Neue Felder gehören auch in Export und Import, siehe unten.

## Export-Format

`app/transfer.py` erzeugt und liest die JSON-Datei. Sie ist unabhängig vom Datenbankschema: Bezüge laufen über **Namen**, nicht über IDs.

    {
      "format": "der-plan-export",
      "version": 7,
      "exported_at": "2026-12-20T10:00:00Z",
      "event": { "name", "date_from", "date_to", "meal_times": {…} },
      "participants": [ { "name", "group", "factor" } ],
      "categories":   [ { "name", "presence_mode", "participants": [Namen] } ],
      "expenses":     [ { "category", "payer", "description", "amount_cents", "incurred_on" } ],
      "recipes":      [ { "name", "persons", "link", "details", "items": [ { "amount", "unit", "name", "note" } ] } ],
      "shopping_checks": [ { "key", "amount" } ],
      "meals":        [ { "recipe", "day", "slot", "description", "details", "link", "cook", "cook_group", "items": [ { "name", "amount", "unit", "note", "checked" } ] } ],
      "shopping":     [ { "name", "amount", "unit", "note", "checked" } ],
      "wish_lists":   [Namen],
      "wishes":       [ { "list", "kind", "text", "participant", "group", "done" } ],
      "presence":     [ { "participant", "day", "from", "to" } ],
      "rooms":        [ { "name", "beds", "members": [ { "participant", "persons" } ] } ],
      "rides":        [ { "driver", "direction", "origin", "time", "seats", "amount_cents", "split", "members": [ … ] } ]
    }

Die Datei enthält **keine** Zugangscodes, keine Adresse und keine IDs.

Import (`import_event(conn, data, target=None)`: mit `target` wird eine bestehende Veranstaltung ersetzt, ohne wird eine neue angelegt):

- Prüft `format` und `version`. Eine **höhere** Version als `VERSION` wird abgelehnt.
- Ältere Dateien bleiben lesbar: Fehlende Felder bekommen Standardwerte (zum Beispiel Standardzeiten der Mahlzeiten).
- Höchstens 5000 Einträge je Liste.
- Rezept-Links, die nicht mit `http://` oder `https://` beginnen, entfallen. Steuerzeichen im Namen werden durch Leerzeichen ersetzt.
- Der Export lässt Anwesenheiten und Essen außerhalb des Zeitraums weg, damit die Datei importierbar bleibt.
- Alles läuft in **einer Transaktion**. Ein Fehler stellt den vorherigen Stand wieder her, die Meldung nennt die Stelle (`TransferError`).
- Beim Import in eine bestehende Veranstaltung werden deren Daten, Name, Zeitraum und Mahlzeitenzeiten ersetzt. Zugangscodes, Adresse und `last_access` bleiben.

Wer ein neues Feld einführt, erweitert **Export und Import** und erhöht `VERSION`, wenn ältere Programmversionen die Datei sonst falsch lesen würden. Der Rundlauf-Test (`test_export_import_roundtrip_and_replace`) vergleicht Export und Re-Export und fällt auf, wenn ein Feld fehlt.

## Produktkatalog

Der Katalog liegt **nicht in der Datenbank**, sondern in der Datei `app/supermarkt.json` (siehe [Architektur](architecture.md#grundprinzipien)). Die Datenbank enthält nur die Namen und Einheiten in der Schreibweise des Katalogs zum Zeitpunkt des Speicherns. Zu jeder Zeile der Einkaufsliste wird die Kategorie bei jeder Abfrage aus dem Katalog bestimmt.

- Beim Schreiben (Rezepte, Artikel) prüft `catalog_item` in `app/main.py` Name, Menge und Einheit gegen den Katalog.
- **Bestandsschutz:** Gespeicherte (Name, Einheit)-Paare dürfen unverändert bleiben, auch wenn sie nicht (mehr) zum Katalog passen. Ihre Kategorie ist dann „Nicht im Katalog“.
- **Import und Vorlage kopieren prüfen den Katalog nicht.**
- `VERSION` des Export-Formats blieb bei den später ergänzten Feldern `amount`, `unit` und `note` bei 7, weil ältere Dateien ohne diese Felder weiter importierbar sind (`_amount`, `_opt`). Test: `test_note_amount_unit_survive_export_and_import`.

## Vorlage kopieren

`copy_structure` in `app/db.py` übernimmt beim Anlegen aus einer Vorlage: Teilnehmer, Kostenkategorien (mit Auswahl und Verteilung), Rezepte samt Zutaten, Listen (ohne Einträge) und Zeiten der Mahlzeiten. Die IDs der Auswahl in `cost_categories.participant_ids` werden dabei auf die neuen Teilnehmer umgeschrieben. Die Notizen der Zutaten (`recipe_items.note`) werden mitkopiert.

## Siehe auch

- [Architektur](architecture.md)
- [API](api.md)
