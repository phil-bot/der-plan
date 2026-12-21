# Backup und Update

Alle Daten liegen in **einer SQLite-Datei**: `/data/app.db` im Volume `der-plan-data`. Ein Backup dieser Datei sichert alles: Veranstaltungen, Zugangscodes (Hashes), hinterlegte E-Mail-Adressen. Die Konfiguration in der `.env` gehört nicht dazu und sollte separat gesichert werden.

Das Backup enthält die Daten aller Veranstaltungen und die Zugangsdaten der Lese-Links im Klartext. Backups wie Passwörter behandeln.

## Backup

### Variante A: im laufenden Betrieb (empfohlen)

Die SQLite-Backup-Funktion erzeugt eine konsistente Kopie, auch wenn gerade jemand schreibt. Im Image gibt es keine `sqlite3`-Kommandozeile, aber Python bringt die Funktion mit:

    docker compose exec app python -c "import sqlite3; s = sqlite3.connect('/data/app.db'); d = sqlite3.connect('/tmp/backup.db'); s.backup(d); d.close(); s.close()"
    docker compose cp app:/tmp/backup.db ./der-plan-$(date +%F).db
    docker compose exec app rm /tmp/backup.db

Ergebnis: eine Datei `der-plan-JJJJ-MM-TT.db` im aktuellen Ordner.

Das Backup enthält die Datenbank, **nicht** den Produktkatalog (`supermarkt.json`). Er liegt im Image oder in einem Bind-Mount, siehe [Produktkatalog erweitern](maintenance-and-cli.md#produktkatalog-erweitern).

Nicht einfach die Datei `app.db` im Volume kopieren, solange der Container läuft: Eine Kopie mitten in einer Schreiboperation kann unbrauchbar sein.

### Variante B: Container anhalten und Volume sichern

    docker compose stop
    docker volume ls                      # Namen des Volumes suchen, meist <Ordnername>_der-plan-data
    docker run --rm -v <Volume>:/data -v "$PWD":/backup python:3.12-slim tar czf /backup/der-plan-data.tar.gz -C /data .
    docker compose start

Das gilt auch für ein Bind-Mount: Dann genügt es, den Container anzuhalten und den Ordner zu kopieren.

### Regelmäßig sichern

Variante A lässt sich per Cron automatisieren, zum Beispiel als kleines Skript:

    #!/bin/sh
    set -e
    cd /pfad/zu/der-plan
    docker compose exec -T app python -c "import sqlite3; s = sqlite3.connect('/data/app.db'); d = sqlite3.connect('/tmp/backup.db'); s.backup(d); d.close(); s.close()"
    docker compose cp app:/tmp/backup.db /pfad/zu/backups/der-plan-$(date +%F).db
    docker compose exec -T app rm /tmp/backup.db

Alte Backups sollte man regelmäßig aufräumen. Eine Veranstaltung wird nach einem Jahr ohne Aufruf automatisch gelöscht (siehe [Wartung](maintenance-and-cli.md#automatische-löschung)). Ein altes Backup enthält sie noch.

## Wiederherstellen

Nur mit angehaltenem Container, damit niemand während des Ersetzens schreibt:

    docker compose down
    docker volume ls                      # Namen des Volumes suchen
    docker run --rm -v <Volume>:/data -v "$PWD":/backup python:3.12-slim \
      sh -c "cp /backup/der-plan-2026-12-20.db /data/app.db && rm -f /data/app.db-journal && chown 1000:1000 /data/app.db"
    docker compose up -d

Die Rechte (`chown 1000:1000`) sind wichtig, weil der Container als Benutzer mit UID 1000 läuft. Nach dem Start prüfen: Veranstaltungsliste mit `docker compose exec app python -m app.cli events` und eine Veranstaltung im Browser öffnen.

**Die Wiederherstellung einmal ausprobieren, bevor man sie braucht.** Ein Backup, das sich nicht einspielen lässt, ist wertlos.

### Einzelne Veranstaltung sichern

Unabhängig vom Backup der ganzen Datenbank kann jeder mit dem Bearbeiten- oder Lese-Link die einzelne Veranstaltung als JSON [exportieren](../guide/export-import-deletion.md#export). Das ist die einfachste Sicherung für Nutzer, und die Datei lässt sich als neue Veranstaltung wieder importieren.

## Update

    docker compose pull && docker compose up -d

1. **Vorher ein Backup machen** (siehe oben).
2. `docker compose pull` lädt die neue Version des Images, `up -d` startet den Container damit neu. Die Daten im Volume bleiben erhalten.
3. Danach die Version prüfen: Sie steht in der Fußzeile des Seitenmenüs und unter `/api/version`.
4. Bei festen Versionen im Image-Tag zuerst den Tag in der `docker-compose.yml` ändern (siehe [Image-Tags](installation-and-configuration.md#image-tags)).

Browser laden nach einem Update die neue Oberfläche beim nächsten Aufruf, weil die App online immer vom Server lädt. Bleibt eine alte Oberfläche hängen, hilft Neuladen oder das Schließen und Öffnen der installierten App.

### Was beim Start mit der Datenbank passiert

Beim Start prüft der Server die Datenbank und baut sie bei Bedarf um:

- Fehlende **Tabellen** werden angelegt.
- Fehlende **Spalten** werden ergänzt. Das betrifft derzeit `events.meal_times`, `participants.factor`, `presence.time_from`, `presence.time_to`, `meals.recipe_id`, `recipe_items.note`, `shopping_items.amount` und `shopping_items.unit`. Bestehende Veranstaltungen behalten Standardwerte (zum Beispiel die Standardzeiten der Mahlzeiten und Faktor 1).
- **Links an Gerichten** (ein früheres Feld) werden an die Notizen des Gerichts angehängt.
- **Notizen eigener Einkaufsartikel** wie „500 g“ oder „6“ werden **einmalig**, genau dann, wenn die Spalte `shopping_items.amount` neu angelegt wird, in Menge und Einheit übernommen, sofern der Artikel im [Katalog](maintenance-and-cli.md#produktkatalog-erweitern) steht und die Einheit zum Produkt passt. Alles andere (zum Beispiel „2 Kisten“) bleibt als Notiz stehen. Ist der Katalog dabei nicht lesbar, bleiben alle Notizen unverändert.

Es werden **keine Daten gelöscht**. Dieser Umbau betrifft ausschließlich die in der aktuellen Version vorhandenen Spalten. Datenbanken aus sehr alten Versionen, denen weitere Spalten fehlen, werden nicht mehr automatisch umgebaut. In dem Fall vor dem Update die Veranstaltungen [exportieren](../guide/export-import-deletion.md#export) und in einer frischen Installation importieren.

### Zurück zu einer älteren Version

Ein Rückschritt auf eine ältere Programmversion mit einer bereits umgebauten Datenbank ist nicht vorgesehen. Wer zurück muss, spielt das **Backup von vor dem Update** wieder ein (siehe oben) und startet die ältere Version.

## Siehe auch

- [Installation und Konfiguration](installation-and-configuration.md)
- [Wartung und Kommandozeile](maintenance-and-cli.md)
