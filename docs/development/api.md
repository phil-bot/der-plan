# API

Die JSON-Schnittstelle liegt unter `/api/…`. Sie wird nur vom eigenen Frontend genutzt und hat **keine Stabilitätszusage**. Sie kann sich mit einer Version ändern.

## Konventionen

- **Format:** Anfragen und Antworten sind JSON (`Content-Type: application/json`). Antworten tragen `Cache-Control: no-store`.
- **Zugang:** Header `Authorization: Bearer <Code>`. Der Code bestimmt Veranstaltung und Rolle (`write` oder `read`). Fehlt er oder ist ungültig: **401**. Schreibende Routen mit Lese-Code: **403**.
- **Methoden:** `GET`, `POST`, `PUT`, `PATCH`, `DELETE`. Kein CORS, kein `HEAD`, kein `OPTIONS`.
- **Erfolg:** immer **200**, auch beim Anlegen. Antwort ist ein Objekt oder eine Liste.
- **Schreibende Routen liefern den neuen Stand zurück** (die komplette Liste der betroffenen Ressource oder bei Kosten den Gesamtstand). Das Frontend braucht dadurch kein Nachladen.
- **Fehler:** `{"error": "<deutscher Text>"}` mit dem Status 400 (Eingabe), 401, 403, 404, 413 (zu groß), 429 (Tageslimit oder zu viele Fehlversuche), 502 (Mailversand), 503 (nicht konfiguriert) oder 500. Der Text ist für Nutzer gedacht und wird im Frontend angezeigt.
- **IDs** stehen im Pfad (`/api/meals/12`). Eine ID aus einer fremden Veranstaltung wird abgelehnt (400, „… gehört nicht zu dieser Veranstaltung“).
- **Größe:** 1 MB, bei den Importen 6 MB.
- **Faktor:** 0 bis 9 in Schritten von 0,25, sonst 400. Ein bereits gespeicherter abweichender Wert darf beim `PATCH` unverändert bleiben.
- **Beträge:** in Anfragen als `amount` in Euro (Zahl oder Text mit Komma, höchstens 1.000.000, bei Fahrten 100.000), in Antworten als `*_cents` (Ganzzahl).
- **Tage:** `JJJJ-MM-TT`, Uhrzeiten `HH:MM`.

Jeder authentifizierte Aufruf setzt den Tag des letzten Aufrufs der Veranstaltung (siehe [Architektur](architecture.md#anfrageablauf)).

## Ohne Anmeldung

| Methode und Pfad | Zweck |
|---|---|
| `GET /api/version` | `{"app_version": "…"}` |
| `POST /api/events` | Veranstaltung anlegen. Body: `secret`, `name`, `email`, `keep_email`, `date_from`, `date_to`, `copy_token` (optional, Link oder Code einer Vorlage). Die Links gehen per Mail, die Antwort enthält nur `{"ok": true, "message": …}`. |
| `POST /api/import` | Veranstaltung aus Exportdatei anlegen. Body: `secret`, `email`, `keep_email`, `data` (Exportobjekt). Bis 6 MB. |

Beide prüfen das Geheimwort (falsch: 403, nach einer Sekunde Verzögerung; nach 5 Fehlversuchen in 10 Minuten je Absender 429), das Tageslimit (429) und den Mailversand (503 nicht konfiguriert, 502 fehlgeschlagen).

## Veranstaltung

| Methode und Pfad | Rolle | Zweck |
|---|---|---|
| `GET /api/event` | beide | Stammdaten: `id`, `name`, `date_from`, `date_to`, `role`, `last_access`, `delete_on`, `days_left`, `has_contact_email`, `app_version`, `meal_times`, `meal_times_default`. Bearbeiter zusätzlich `contact_email` und `read_url`. |
| `PATCH /api/event` | write | Name und Zeitraum ändern (`name`, `date_from`, `date_to`). Der Name darf keine Steuerzeichen enthalten. 400, wenn Anwesenheiten oder Essen durch den neuen Zeitraum herausfallen würden. |
| `PATCH /api/event/meal-times` | write | Zeiten der Mahlzeiten setzen (`morgens`, `mittags`, `kuchen`, `abends`) oder mit `{"reset": true}` zurücksetzen. |
| `POST /api/event/share-link` | write | Neuen Lese-Link erzeugen (sperrt den alten). Antwort `{"url": …}`. |
| `PATCH /api/event/contact` | write | Adresse für den Export vor der Löschung setzen oder (leer) entfernen. Body `email`. |
| `POST /api/event/import` | write | Daten der Veranstaltung durch eine Exportdatei ersetzen. Body `data`. Bis 6 MB. |
| `DELETE /api/event` | write | Veranstaltung endgültig löschen. Antwort `{"deleted": true}`. |
| `GET /api/export` | beide | Export als JSON ([Format](data-model.md#export-format)). |
| `GET /api/revision` | beide | `{"revision": "<Start>-<Zähler>"}`. Ändert sich bei jeder schreibenden Anfrage der Veranstaltung und nach jedem Neustart des Servers. Grundlage der Live-Aktualisierung. |

## Teilnehmer und Anwesenheit

| Methode und Pfad | Rolle | Zweck |
|---|---|---|
| `GET /api/participants` | beide | Liste `{id, name, group_name, factor}`. |
| `POST /api/participants` | write | Anlegen: `name`, `group_name`, `factor`. Gibt es die Kategorie „Fahrtkosten“, wird der Teilnehmer dort aufgenommen. Antwort: Liste. |
| `PATCH /api/participants/{id}` | write | Ändern: `name` (Pflicht), `group_name` (fehlt es, wird die Gruppe geleert), `factor` (optional). |
| `DELETE /api/participants/{id}` | write | Entfernen. 400, wenn Ausgaben oder Fahrten mit Kosten bestehen. |
| `GET /api/presence` | beide | Liste `{participant_id, day, time_from, time_to}`. |
| `PUT /api/presence` | write | Tag setzen oder entfernen: `participant_id`, `day`, `present` (Boolean), optional `time_from`, `time_to`. Der Tag muss im Zeitraum liegen. |

## Kosten

Alle Routen unter `/api/costs…` antworten mit dem **Gesamtstand**:

    {
      "unassigned_cents": 0,
      "rides": [ … alle Fahrten, auch ohne Kosten … ],
      "persons": [ … ],
      "categories": [ { id, name, participants, presence_mode } ],
      "expenses": [ … ],
      "balances": [ { person_id, name, balance_cents } ],
      "transfers": [ { from, to, amount_cents } ]
    }

| Methode und Pfad | Rolle | Zweck |
|---|---|---|
| `GET /api/costs` | beide | Gesamtstand. |
| `POST /api/costs/categories` | write | Kategorie anlegen (`name`). |
| `PUT /api/costs/categories/{id}` | write | `name`, `participant_ids`, `presence_mode` (`none` oder `presence_days`) ändern. Beliebige Teilmenge. |
| `DELETE /api/costs/categories/{id}` | write | Löschen. 400, solange es Ausgaben gibt. |
| `POST /api/costs/expenses` | write | Ausgabe: `category_id`, `payer_id`, `description`, `amount`, `incurred_on`. |
| `PUT /api/costs/expenses/{id}` | write | Ausgabe ändern (dieselben Felder). |
| `DELETE /api/costs/expenses/{id}` | write | Ausgabe löschen. |

**Fahrtkosten** laufen nicht über diese Routen, sondern über `PUT /api/rides/{id}` mit `amount` und `split` (siehe unten). Die Antwort von `GET /api/costs` enthält alle Fahrten unter `rides`.

## Essen, Rezepte, Einkauf

| Methode und Pfad | Rolle | Zweck |
|---|---|---|
| `GET /api/meals` | beide | Gerichte mit Koch, Artikeln (`items`), Rezept (`recipe`), Mitessenden (`persons`) und hochgerechneten Zutaten (`ingredients`). |
| `POST /api/meals` | write | Gericht anlegen: `day`, `slot`, `description`, `details`, `cook_id` oder `cook_group`, `recipe_id`. |
| `PATCH /api/meals/{id}` | write | Beliebige dieser Felder ändern. |
| `DELETE /api/meals/{id}` | write | Gericht löschen (zugehörige Artikel entfallen). |
| `POST /api/meals/{id}/items` | write | Artikel an einem Gericht anlegen (`name`, `amount`, `unit`, `note`, mit [Katalogprüfung](#katalogprüfung)). **Wird von der Oberfläche nicht mehr verwendet**, bleibt aber erhalten und ist Teil von Export und Import (`meals[].items`). |
| `GET /api/recipes` | beide | Rezepte mit Zutaten. |
| `POST /api/recipes`, `PUT /api/recipes/{id}` | write | Rezept speichern: `name`, `persons`, `link`, `details`, `items` (`[{amount, unit, name, note}]`, höchstens 100, jede Zutat mit [Katalogprüfung](#katalogprüfung)). Die Notiz hat bis zu 150 Zeichen. |
| `DELETE /api/recipes/{id}` | write | Rezept löschen (Gerichte bleiben). |
| `GET /api/shopping` | beide | Einkaufsliste: freie Artikel (und Artikel an Gerichten) sowie die zusammengefassten Zutaten aus Rezepten, **nach Katalog-Kategorie sortiert** (dann erledigte nach unten, dann Name). Jede Zeile hat `name`, `amount`, `unit`, `quantity` (Anzeigetext), `note`, `checked` und `category` (`{id, name, sort}`, ohne Treffer `{"id": "unbekannt", "name": "Nicht im Katalog", "sort": 1000}`). Artikel haben `id` und `meal_id`, Rezept-Zutaten `key`, `from` (Rezepte) und `open` (Menge unvollständig). Für die gemeinsame Anzeige hat jede Zeile `group`, `group_name` und `total` (Summe aller Zeilen derselben Gruppe mit demselben Haken-Stand). |
| `POST /api/shopping` | write | Artikel anlegen: `name`, `amount`, `unit`, `note` (mit [Katalogprüfung](#katalogprüfung)). |
| `PATCH /api/shopping/{id}` | write | `name`, `amount`, `unit`, `note`, `checked` ändern. Die Katalogprüfung läuft nur, wenn `name`, `amount` oder `unit` im Body stehen. Reines Abhaken prüft nichts. |
| `DELETE /api/shopping/{id}` | write | Artikel löschen. |
| `PUT /api/shopping/ingredient` | write | Haken an einer Rezept-Zutat: `key` (Schlüssel aus der Liste), `checked`. |

Alle schreibenden Routen antworten mit der vollständigen Liste ihrer Ressource (Gerichte, Rezepte, Einkaufsliste).

### Produktkatalog

| Methode und Pfad | Rolle | Zweck |
|---|---|---|
| `GET /api/supermarkt` | beide | Katalog für die Vorschläge im Frontend: `products` (`[{name, unit, category, units, aliases}]`, `aliases` sind Synonyme, `units` sind die erlaubten Einheiten in Anzeige-Schreibweise, die erste ist die Vorgabe), `categories` (`[{id, name, sort}]`, sortiert) und `units` (alle wählbaren Einheiten). |

### Katalogprüfung

Rezept-Zutaten, eigene Artikel und Artikel an Gerichten laufen durch `catalog_item` in `app/main.py`:

- Der **Name** muss im Katalog stehen. Mehrzahl, Einzahl und Umlaute werden erkannt („Zwiebeln“, „Äpfel“). Gespeichert wird die Schreibweise des Katalogs.
- Die **Menge** ist leer oder eine Zahl von 0 bis 1 000 000 (Komma oder Punkt). Ohne Menge entfällt die Einheit.
- Mit Menge muss die **Einheit** zu den erlaubten Einheiten des Produkts gehören. Die Schreibweise wird angeglichen („stück“ zu „Stück“, „pck.“ zu „Pck.“). Eine leere Einheit zählt als „Stück“, wenn das erlaubt ist.
- **Bestandsschutz:** Ein bereits gespeichertes (Name, Einheit)-Paar bleibt unverändert zulässig (bei Rezepten die Paare der bisherigen Zutaten, bei `PATCH /api/shopping/{id}` das Paar des Artikels).
- Verstöße geben 400 mit Texten wie „„X“ steht nicht im Katalog. Bitte einen Vorschlag aus der Liste wählen.“, „Bitte für „X“ eine Einheit wählen: …“, „„X“ gibt es nicht in der Einheit „u“. Möglich: …“ oder „Die Einheit „u“ ist unbekannt. …“.

Der Import (`/api/import`, `/api/event/import`) prüft den Katalog nicht.

## Listen

| Methode und Pfad | Rolle | Zweck |
|---|---|---|
| `GET /api/wish-lists` | beide | Listen `{id, name, position}`. |
| `POST /api/wish-lists`, `PATCH /api/wish-lists/{id}` | write | Anlegen und Umbenennen (`name`, höchstens 80 Zeichen, eindeutig). |
| `DELETE /api/wish-lists/{id}` | write | Liste samt Einträgen löschen. |
| `GET /api/wishes` | beide | Einträge mit `kind`, `done`, Person und Gruppe. |
| `POST /api/wishes` | write | Eintrag anlegen: `list_id`, `text`, `participant_id` oder `group_name`. |
| `PATCH /api/wishes/{id}` | write | `text`, `list_id`, Person/Gruppe oder `done` ändern. |
| `DELETE /api/wishes/{id}` | write | Eintrag löschen. |

`kind` bestimmt der Server aus der Person: mit Person oder Gruppe `bring`, sonst `wish`. Der Aufrufer sendet ihn nicht.

## Zimmer und Fahrten

Beide Ressourcen teilen sich dieselben Routen, aufgebaut mit `register()` in `app/main.py`:

| Methode und Pfad | Rolle | Zweck |
|---|---|---|
| `GET /api/rooms`, `GET /api/rides` | beide | Liste mit `members: [{participant_id, persons}]`. |
| `POST /api/rooms`, `POST /api/rides` | write | Anlegen. |
| `PUT /api/rooms/{id}`, `PUT /api/rides/{id}` | write | Ändern. |
| `DELETE /api/rooms/{id}`, `DELETE /api/rides/{id}` | write | Löschen. |
| `PUT /api/rooms/{id}/members`, `PUT /api/rides/{id}/members` | write | Plätze einer Person setzen: `participant_id`, `persons` (0 entfernt sie). |

Felder: Zimmer `name`, `beds` (1 bis 99). Fahrt `driver_id`, `direction` (`hin` oder `rueck`), `origin` (bis 120 Zeichen), `time` (bis 40 Zeichen), `seats` (0 bis 60), optional `amount` (Euro) und `split` (`riders` oder `all`). Sind `amount` und `split` im Body **nicht** enthalten, bleiben die Kosten der Fahrt unverändert.

Nach jedem Schreiben läuft `check_places`: Niemand darf mehr Betten oder Plätze haben, als sein Faktor (aufgerundet) hergibt. Autos dürfen nicht überbucht werden, Zimmer schon. Bei einem Verstoß wird alles zurückgerollt (400). Beim Ändern einer Fahrt wird der Fahrer aus deren Mitfahrern entfernt.

## Siehe auch

- [Datenmodell](data-model.md)
- [Frontend](frontend.md)
