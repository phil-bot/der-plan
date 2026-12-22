# Wartung und Kommandozeile

## Kommandozeile

Die Betreiber-Kommandozeile arbeitet direkt auf der Datenbank und braucht weder Geheimwort noch Mailversand. Im Container:

    docker compose exec app python -m app.cli <Befehl>

| Befehl | Wirkung |
|---|---|
| `events` | Listet alle Veranstaltungen mit ID, Name, Zeitraum und Tag des letzten Aufrufs. |
| `new-event "Name" [von] [bis]` | Legt eine Veranstaltung an (Datum als `JJJJ-MM-TT`) und gibt beide Links aus. Es wird **keine Mail** gesendet und keine Adresse gespeichert. |
| `token <id> write` / `token <id> read` | Erzeugt einen **zusätzlichen** Bearbeiten- oder Lese-Link. Das ist der Weg, wenn jemand den Bearbeiten-Link verloren hat. |
| `revoke <id>` | Sperrt **alle** Links der Veranstaltung, Bearbeiten und Lesen. Danach mit `token` neue Links erzeugen. |
| `delete <id>` | Löscht die Veranstaltung mit allen Daten, ohne Rückfrage. |

Beispiele:

    docker compose exec app python -m app.cli events
    docker compose exec app python -m app.cli new-event "Sommerfest" 2027-07-02 2027-07-04
    docker compose exec app python -m app.cli token 3 write

Wichtig:

- Die Ausgabe enthält **Zugangslinks**. Nur im Terminal des Betreibers verwenden, nicht in Logs, Tickets oder Chats einfügen.
- Die Links bestehen aus `BASE_URL` und dem Code. Ist `BASE_URL` im Container nicht gesetzt, zeigen sie auf `http://localhost:8080`.
- Ein per `token … read` erzeugter Lese-Link ersetzt einen bestehenden Lese-Link **nicht**, im Teilen-Dialog erscheint jedoch immer nur der jüngste Lese-Link.
- Der Befehl ohne oder mit unbekanntem Argument gibt die Kurzhilfe aus.

## Logs

    docker compose logs -f app

- Beim Start meldet der Server fehlende Konfiguration („CREATE_SECRET ist nicht gesetzt“, „Kein E-Mail-Versand konfiguriert“) und `DER PLAN läuft auf Port 8080`.
- Zugangscodes werden in den Zugriffszeilen durch `***` ersetzt. Die regelmäßige Abfrage der Aktualisierung (`/api/revision`) wird nicht protokolliert.
- Als Client-Adresse steht die des Reverse-Proxys, weil der Server `X-Forwarded-For` nicht auswertet.
- Ist die Katalogdatei nach einer Änderung nicht lesbar, steht `supermarkt.json nicht lesbar, letzter Stand bleibt aktiv: …` im Log.
- Unerwartete Fehler erscheinen als `Fehler bei <Methode> <Pfad>: …`. Die Nutzer sehen nur „Interner Fehler“.
- Mit `MAIL_MODE=log` stehen Mails samt Links im Log. Nur zum Testen.

## Automatische Löschung

Der Server löscht Veranstaltungen, die **ein Jahr lang nicht aufgerufen** wurden (siehe [Anleitung für Nutzer](../guide/export-import-deletion.md#automatische-löschung)). Aus Betreibersicht:

- Geprüft wird beim Start und danach alle 6 Stunden. Die Meldung „N abgelaufene Veranstaltung(en) automatisch gelöscht.“ erscheint im Log.
- Als Aufruf zählt jeder Zugriff mit gültigem Link. Gespeichert wird nur der Tag. Die Spalte „zuletzt aufgerufen“ der Kommandozeile zeigt ihn. Löschdatum = dieser Tag plus ein Jahr.
- **Ohne hinterlegte Adresse** wird still gelöscht.
- **Mit Adresse** geht vorher ein Export per Mail raus. Schlägt der Versand fehl, wird nicht gelöscht, und der nächste Lauf versucht es erneut. Dann steht im Log: „Export vor der Löschung von Veranstaltung N fehlgeschlagen: …“. Ist der Mailversand dauerhaft kaputt, bleiben diese Veranstaltungen dauerhaft bestehen.
- Es gibt keine Warnmail an die Nutzer, keinen Papierkorb und keine Wiederherstellung außer über ein [Backup](backup-and-update.md).
- Die Frist von einem Jahr ist fest eingebaut, es gibt keine Einstellung dafür. Wer eine Veranstaltung dauerhaft behalten will, ruft sie regelmäßig auf.

## Betrieb

- **Healthcheck:** Das Image prüft alle 30 Sekunden per HTTP auf `127.0.0.1:8080`, ob die Startseite antwortet. Der Status steht in `docker compose ps`.
- **Neustart:** Der Server hält einen Zähler für Änderungen im Speicher (für die Live-Aktualisierung). Nach einem Neustart setzt er sich zurück. Das ist unkritisch: Offene Browser laden dann einmal neu.
- **Last:** Der Server verarbeitet Anfragen in Threads, aber alle Datenbankzugriffe laufen nacheinander unter einer Sperre. Das reicht für viele gleichzeitige Nutzer einer Veranstaltung. Für sehr viele parallele Veranstaltungen ist die App nicht gedacht.
- **Größenlimits:** normale Anfragen bis 1 MB, Import bis 6 MB.
- **Verbindungen:** Kommen 30 Sekunden lang keine Daten, schließt der Server die Verbindung. Die Zahl gleichzeitiger Verbindungen begrenzt er nicht, das ist Aufgabe des Reverse-Proxys.
- **Datenschutz:** Der Server speichert keine Benutzerkonten. Gespeichert werden Zugangscodes (Bearbeiten-Link nur als Hash, Lese-Link zusätzlich im Klartext), optional eine E-Mail-Adresse je Veranstaltung und die Veranstaltungsdaten. Die Adresse dient nur dem Export vor der Löschung und wird mit der Veranstaltung gelöscht.

## Fehlersuche

| Meldung oder Symptom | Ursache und Abhilfe |
|---|---|
| „Anlegen ist deaktiviert (CREATE_SECRET nicht gesetzt).“ | `CREATE_SECRET` in der `.env` setzen, Container neu starten. |
| „E-Mail-Versand ist nicht konfiguriert. Veranstaltungen können nicht angelegt werden.“ | `SMTP_HOST` (und die übrigen SMTP-Variablen) setzen. |
| „Geheimwort falsch.“ | Eingabe stimmt nicht mit `CREATE_SECRET` überein. Die Antwort kommt absichtlich verzögert. |
| „Zu viele Fehlversuche.“ | 5 falsche Geheimwörter innerhalb von 10 Minuten vom selben Absender. Warten oder den Container neu starten. Trifft es alle Nutzer zugleich, fehlt hinter dem Reverse-Proxy [`TRUST_PROXY`](installation-and-configuration.md#konfiguration). |
| „Außerhalb des neuen Zeitraums gibt es noch Einträge“ | Zuerst die genannten Anwesenheiten und Essen entfernen, dann den Zeitraum ändern. |
| „Tageslimit für neue Veranstaltungen erreicht.“ | `MAX_EVENTS_PER_DAY` erhöhen oder 24 Stunden warten. |
| „Die E-Mail konnte nicht gesendet werden.“ | SMTP-Server, Port, Zugangsdaten oder STARTTLS prüfen (siehe [E-Mail-Versand](installation-and-configuration.md#e-mail-versand)). Die genaue Ursache steht im Log hinter „Zugangsmail fehlgeschlagen: …“. |
| „Zugang ungültig. Bitte den Link aus deiner E-Mail verwenden.“ | Der Code ist falsch, gesperrt (`revoke`), als Lese-Link ersetzt oder die Veranstaltung ist gelöscht. Mit `events` und `token` prüfen. |
| Links in Mails zeigen auf `localhost` | `BASE_URL` falsch (siehe [Konfiguration](installation-and-configuration.md#konfiguration)). |
| Container ist `unhealthy` | `docker compose logs app` ansehen. Meist ein Startfehler, etwa fehlende Schreibrechte auf `/data` (Bind-Mount, UID 1000). |
| Nach einem Update zeigt der Browser die alte Oberfläche | Die App lädt die Oberfläche online immer frisch vom Server. Bleibt eine alte Fassung sichtbar, Seite hart neu laden und prüfen, ob ein Proxy oder CDN davor Antworten zwischenspeichert. Der Server sendet keine `Cache-Control`-Header für die Oberfläche. |
| „… steht nicht im Katalog. Bitte einen Vorschlag aus der Liste wählen.“ | Das Produkt fehlt in `supermarkt.json`, siehe [Produktkatalog erweitern](#produktkatalog-erweitern). |
| Der Import einer Datei schlägt fehl | Die Meldung nennt die Stelle (zum Beispiel ein Datum außerhalb des Zeitraums). Dateien bis 5 MB. Dateien aus einer neueren Version werden abgelehnt. |

## Produktkatalog erweitern

Zutaten und Einkaufsartikel kommen aus `app/supermarkt.json` (siehe [Katalog](../guide/meals-and-shopping.md#katalog)). Die Datei besteht aus drei Teilen:

| Teil | Inhalt |
|---|---|
| `categories` | Abteilungen mit `name` und `sortOrder` (Reihenfolge in der Einkaufsliste). |
| `unitConversions` | Einheit (`kg`, `el`, `dose` …) mit `to` (`g`, `ml` oder `stk`) und `factor`. |
| `products` | Schlüssel (klein geschrieben) mit `name`, `categoryId`, `unit` (`g`, `ml` oder `stk`), `units` (erlaubte Einheiten), optional `density` (g je ml) und `pieceWeight` (g je Stück). |

Der Server liest die Datei bei jeder Änderung neu ein, ein Neustart ist nicht nötig. Ist die Datei gerade fehlerhaft, bleibt der letzte gültige Stand aktiv und der Fehler steht im Log. Im Docker-Image liegt die Datei unter `/app/app/supermarkt.json`. Ohne neues Image lässt sie sich als Bind-Mount ersetzen:

```yaml
volumes:
  - ./supermarkt.json:/app/app/supermarkt.json:ro
```

`units` ist eine Liste der Einheiten, in denen man das Produkt erfassen darf, zum Beispiel `"units": ["g", "kg", "EL", "TL", "Tasse"]`. Die erste ist die Vorgabe in der Auswahl. Erlaubt sind die Einheiten aus `unitConversions` sowie `g`, `ml` und `stk` (Schreibweisen wie „Stück“, „Pck.“ oder „EL“ gehen auch). Unbekannte Einträge werden ignoriert. Fehlt `units`, greift eine Automatik: die Einheit des Produkts samt `kg` oder `l`, Stück mit `pieceWeight` und ml, l, EL, TL, Tasse mit `density`. Dose, Glas, Becher, Pck., Päckchen, Bund, Scheibe, Prise und Messerspitze gibt es nur über `units`.

**Synonyme und Packungsgrößen:**

- `synonyms` ordnet weitere Schreibweisen einem Produkt-Schlüssel zu (`"klopapier": "toilettenpapier"`). Ein echter Produktname geht immer vor.
- `unitOverrides` am Produkt gibt an, wie viel eine Dose, ein Glas oder eine Packung enthält, in der Einheit des Produkts (g, ml oder Stück). Der Wert geht vor dem Pauschalwert aus `unitConversions`.
- Eingetragen wird die **nutzbare Menge**: das Abtropfgewicht bei Ware, die man abgießt (Mais, Bohnen, Gurken, Obst), sonst der gesamte Inhalt (Tomaten, Kokosmilch, Eintopf). Die vorhandenen Werte sind Richtwerte.

Namen sollten im Singular stehen oder so, wie man sie im Rezept schreibt. Mehrzahl und Einzahl findet die App selbst. Namen müssen eindeutig sein. Auch der Schlüssel eines Produkts zählt als Name. Weitere Schlüssel in der Datei (`defaultUnit`, `synonyms`, `unitAliases`) liest der Server derzeit nicht.

Gut zu wissen:

- Der Katalog liegt **im Image** (oder im Bind-Mount), nicht im Volume `/data` und nicht in der Datenbank. Ein [Backup](backup-and-update.md#backup) der Datenbank sichert ihn nicht. Eine eigene Katalogdatei gehört in die eigene Sicherung.
- Die Datei muss für den Benutzer im Container (UID 1000) lesbar sein.
- Beim Bind-Mount einer **einzelnen Datei** sieht der Container unter Umständen weiter die alte Fassung, wenn ein Editor die Datei ersetzt statt zu überschreiben. Dann den Container neu starten (`docker compose restart app`).
- Fehlt die Datei, schlagen alle Aktionen mit Katalog (Rezepte, Einkaufsliste, Vorschläge) mit „Interner Fehler“ fehl. Ist sie vorhanden, aber fehlerhaft, bleibt der letzte gültige Stand aktiv. Nur beim allerersten Laden nach dem Start gibt es noch keinen, dann kommt derselbe Fehler.
- Produkte, die später aus dem Katalog entfernt werden, bleiben in bestehenden Rezepten und Einkaufslisten erhalten (Bestandsschutz). Sie stehen in der Einkaufsliste unter „Nicht im Katalog“.

## Bekannte Grenzen

- Der Lese-Link lässt sich jederzeit im Teilen-Dialog wieder anzeigen oder ersetzen. Der **Bearbeiten-Link** wird nur als Hash gespeichert. Wer ihn verloren hat, braucht den Betreiber (`token <id> write`) oder eine Exportdatei.
- Es gibt keine Benutzerkonten. Wer einen Bearbeiten-Link hat, hat volle Rechte.
- Die Aktualisierung zwischen mehreren Nutzern ist eine Abfrage alle 3 Sekunden, kein Echtzeit-Abgleich.
- Der Betrieb unter einem Unterpfad (`/plan/`) wird nicht unterstützt, siehe [Reverse-Proxy](reverse-proxy.md#anforderungen-an-den-proxy).
- Genau eine Instanz je Datenbank, keine Hochverfügbarkeit.

## Siehe auch

- [Installation und Konfiguration](installation-and-configuration.md)
- [Backup und Update](backup-and-update.md)
- [Reverse-Proxy](reverse-proxy.md)
