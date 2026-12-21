# Dokumentation von DER PLAN

Die Dokumentation ist nach Zielgruppe gegliedert. Der Inhalt beschreibt den Stand des Codes.

## Für Nutzer: `guide/`

Wie man DER PLAN benutzt. Eine Datei je Thema, in der Reihenfolge, in der man sie braucht.

| Datei | Inhalt |
|---|---|
| [access-and-sharing.md](guide/access-and-sharing.md) | Magic-Link, Bearbeiten- und Lese-Link, Veranstaltung anlegen, Vorlage übernehmen, Teilen |
| [participants-and-attendance.md](guide/participants-and-attendance.md) | Teilnehmer, Faktor, Gruppen, Anwesenheit, Ankunft und Abreise |
| [costs.md](guide/costs.md) | Kategorien, Ausgaben, Ausgleich, Fahrtkosten |
| [meals-and-shopping.md](guide/meals-and-shopping.md) | Essensplan, Rezepte, Produktkatalog, Mengen, Mitessende, Einkaufsliste |
| [lists.md](guide/lists.md) | Packlisten und Wünsche |
| [rooms.md](guide/rooms.md) | Zimmeraufteilung |
| [rides.md](guide/rides.md) | Fahrgemeinschaften |
| [export-import-deletion.md](guide/export-import-deletion.md) | Export, Import, Löschen, automatische Löschung nach einem Jahr |
| [app-and-menu.md](guide/app-and-menu.md) | Seitenmenü, mehrere Veranstaltungen, Aktualisierung, Installation als App |

## Für Betreiber: `operations/`

Wie man DER PLAN betreibt.

| Datei | Inhalt |
|---|---|
| [installation-and-configuration.md](operations/installation-and-configuration.md) | Installation, alle Umgebungsvariablen, E-Mail-Versand, Rechte, Image-Tags |
| [reverse-proxy.md](operations/reverse-proxy.md) | HTTPS, Anforderungen an den Proxy, Beispiel mit Traefik |
| [backup-and-update.md](operations/backup-and-update.md) | Sichern, Wiederherstellen, Update, Verhalten der Datenbank beim Start |
| [maintenance-and-cli.md](operations/maintenance-and-cli.md) | Kommandozeile, Logs, automatische Löschung, Produktkatalog erweitern, Fehlersuche, bekannte Grenzen |

## Für Entwickler: `development/`

Wie DER PLAN gebaut ist und wie man daran mitarbeitet.

| Datei | Inhalt |
|---|---|
| [architecture.md](development/architecture.md) | Aufbau, Anfrageablauf, Sicherheitsmodell, Parallelität |
| [data-model.md](development/data-model.md) | Tabellen, Löschverhalten, Migration, Export-Format |
| [api.md](development/api.md) | Alle Endpunkte mit Rollen und Feldern |
| [frontend.md](development/frontend.md) | Ladereihenfolge, Tabs, Bausteine, Nur-Lesen, Aktualisierung, Service Worker |
| [tests-and-release.md](development/tests-and-release.md) | Tests, CI, Release, Pflege der Doku |

Mitwirkende finden die verbindlichen Arbeitsregeln in [`CLAUDE.md`](../CLAUDE.md) im Hauptverzeichnis.
