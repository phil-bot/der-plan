# Frontend

Das Frontend ist eine einzelne Seite mit Vanilla-JavaScript, ohne Framework, ohne Bundler und ohne Build-Schritt. Die Dateien unter `static/` werden unverändert ausgeliefert. Der Code ist in deutscher Sprache kommentiert, die Oberflächentexte sind deutsch.

## Laden und globale Namen

`static/index.html` lädt alle Skripte **klassisch** (`<script src>`, kein ES-Modul) in fester Reihenfolge:

1. `js/ui/farben.js` im `<head>` (setzt Farbschema und Darstellung vor dem ersten Zeichnen)
2. `js/core/config.js`, `dom.js`, `datum.js`, `refresh.js`
3. `js/ui/formulare.js`, `karte.js`, `personen.js`, `teilen.js`, `faktor.js`, `installieren.js`, `verlauf.js`, `katalog.js`, `produktzeile.js`
4. `js/views/kosten.js`, `einkauf.js`, `essen.js`, `listen.js`, `anwesenheit.js`, `planung.js`, `einstellungen.js`
5. `js/app.js` (ruft am Ende `start()` auf)

Alle Dateien teilen sich **den globalen Namensraum**. Konsequenzen:

- Zwei `const`/`let` mit gleichem Namen in verschiedenen Dateien brechen die Seite (Syntaxfehler beim Laden). Neue Namen vorher mit `grep` prüfen.
- Aufgerufen wird erst zur Laufzeit. Eine Datei darf Funktionen einer später geladenen Datei in Handlern verwenden, nicht aber beim Laden selbst.
- Der Zustand liegt in globalen Variablen aus `core/config.js`: `TOKEN`, `ROLE`, `EVENT`, `current` (aktiver Tab) und die Bearbeiten-Zustände (`editingRecipe`, `editingWish`, `editingPart`, `catFormOpen`, `listFormOpen`, `editingList`, `activeList`, `editingShop`, `packPerson`). Einen neuen Bearbeiten-Zustand dort anlegen und beim Tabwechsel mitdenken.

## Start

`start()` in `app.js`:

1. Nimmt den Code aus der Adresszeile (`/<Code>`, oder die ältere Form `?t=<Code>`) als `TOKEN`.
2. Ohne Code zeigt es die **Startseite** (neue Veranstaltung, Import, „Meine Veranstaltungen“).
3. Mit Code lädt es `GET /api/event`, setzt `EVENT` und `ROLE`, merkt die Veranstaltung im Browser (`rememberEvent` in `ui/verlauf.js`, `localStorage`), zeigt Tabs und öffnet den Tab `current` (zu Beginn `kosten`). Danach startet es die Aktualisierung (`setInterval`, `visibilitychange`, `focus`).
4. Bei einem Fehler zeigt `renderInvalid` die Seite „Zugang nicht möglich“. Nur bei **401** wird die Veranstaltung zusätzlich im Browser als ungültig markiert (`markEventInvalid`), nicht bei Netzfehlern.

## Tabs und Ansichten

| Schlüssel (`TABS`) | Beschriftung | Datei | Renderfunktion |
|---|---|---|---|
| `kosten` | Kosten | `views/kosten.js` | `kosten` |
| `einkauf` | Einkauf | `views/einkauf.js` | `einkauf` |
| `essen` | Essen | `views/essen.js` | `essen` |
| `wuensche` | Listen | `views/listen.js` | `wuensche` |
| `anwesenheit` | Teilnehmer & Anwesenheit | `views/anwesenheit.js` | `anwesenheit` |
| `zimmer` | Zimmeraufteilung | `views/planung.js` | `zimmer` |
| `fahrten` | Fahrgemeinschaften | `views/planung.js` | `fahrten` |
| `einstellungen` | Einstellungen | `views/einstellungen.js` | `einstellungen` |

Der Schlüssel `wuensche` heißt historisch so, die Ansicht ist die Seite „Listen“. `planung.js` baut Zimmer und Fahrten aus **einer** gemeinsamen Funktion (`planView`), weil beide nach demselben Muster funktionieren.

Eine Renderfunktion bekommt das Element `#view`, lädt ihre Daten über `api()` und setzt `view.innerHTML` neu. Ereignisse werden danach per `onclick` und `onsubmit` an die neuen Elemente gehängt. Es gibt keine Zustandsverwaltung und keinen virtuellen DOM: Jede Änderung ruft die API und rendert den Tab neu.

### Neuer Tab

1. Eintrag in `TABS` (`core/config.js`)
2. Icon in `ICONS` (`core/dom.js`) und `TAB_ICONS` (`app.js`)
3. Renderfunktion in einer Datei unter `js/views/` und Eintrag in `RENDERERS` (`app.js`)
4. `<script>`-Zeile in `index.html` und Eintrag in `SHELL` von `sw.js`, danach `CACHE` hochzählen (siehe unten)
5. Soll er live aktualisiert werden: Eintrag in `LIVE_TABS` (`core/refresh.js`)
6. Mit dem Lese-Link prüfen

## Bausteine

| Baustein | Datei | Zweck |
|---|---|---|
| `$`, `esc` | `core/dom.js` | Kurzform für `querySelector`, HTML-Escaping. **Jeder** Text von Nutzern geht durch `esc()`, bevor er in HTML landet. |
| `api(method, path, body)` | `core/dom.js` | Ruft `/api/<path>` mit dem Code im Header. Wirft bei Fehlern einen `Error` mit der Meldung des Servers (`err.status` ist der HTTP-Status). |
| `act(...)` | `core/dom.js` | Wie `api`, zeigt bei einem Fehler zusätzlich einen Hinweis (`toast`) und wirft weiter. Es lädt **nichts** neu. |
| `quiet(promise)` | `core/dom.js` | Schluckt Fehler, die `act` schon angezeigt hat: `await quiet(act(…))`. |
| `toast(text)` | `core/dom.js` | Kurzer Hinweis unten. |
| `icon`, `ibtn` | `core/dom.js` | SVG-Icons und Icon-Buttons. Jeder Icon-Button braucht `aria-label` und `title` (macht `ibtn`). |
| `formData(form)` | `core/dom.js` | Formularfelder als Objekt. |
| `fmtDay`, `fmtDE`, `daysOf`, `dayLabel`, `daySelect`, `participantOptions` | `core/datum.js` | Datum und Auswahlfelder. `daysOf` liefert höchstens 62 Tage. |
| `plusHead`, `newActions` | `ui/karte.js` | Kartenkopf mit „+“ und die Schaltflächen „Abbrechen/Speichern“ eingeblendeter Formulare. |
| `field`, `choice`, `places` | `ui/formulare.js` | Formularfelder; `places(p)` rechnet den Faktor auf Plätze (aufrunden). |
| Faktor-Dialog, Personen-Auswahl, Teilen-Dialog, Menü | `ui/faktor.js`, `personen.js`, `teilen.js`, `verlauf.js` | Wiederverwendbare Dialoge. |
| `installieren.js`, `farben.js` | `ui/` | Installationsknopf (PWA), Farbschema und Darstellung. |
| `loadCatalog`, `catalogProduct`, `checkCatalogInput` | `ui/katalog.js` | Lädt den Produktkatalog einmal (`GET /api/supermarkt`), legt die Vorschlagsliste `<datalist id="products">` in die Seite und findet Produkte zu einem getippten Namen. |
| `productRow`, `rowData`, `unitOptionsHtml` | `ui/produktzeile.js` | Eingabezeile Produkt, Menge, Einheit, Notiz. Rezept-Editor und Einkaufsliste nutzen dieselbe Zeile. |

Neue gemeinsame Bausteine gehören nach `js/ui/`, nicht in eine Ansicht. Doppelte Logik zwischen Ansichten (zum Beispiel Zimmer und Fahrten) wird vereinheitlicht, nicht kopiert.

### Produktkatalog im Frontend

- Tabs, die Produktzeilen zeigen (`einkauf`, `essen`), rufen `loadCatalog()` beim Rendern auf, parallel zu ihren Daten. Danach ist `CATALOG` gesetzt.
- Felder mit Produktnamen tragen `data-catalog` und `list="products"`. Beim Tippen setzt `checkCatalogInput` eine Browser-Fehlermeldung („Nicht im Katalog …“), wenn der Name nicht passt. Ausgenommen ist der unveränderte Ursprungswert (Altdaten bleiben speicherbar).
- Wird ein Produkt gewählt, zeigt die Einheitenauswahl nur noch dessen `units`. Eine gespeicherte Einheit bleibt wählbar, auch wenn der Katalog sie nicht (mehr) kennt.
- **Endgültig entscheidet der Server** (`catalog_item`). Das Frontend ist nur Komfort.
- Die **Namenssuche** in `catalogProduct` muss dieselbe Reihenfolge wie `supermarkt.find` im Backend haben (gleicher Name, ohne Plural-Endung, Katalogname ohne Endung, jeweils erst genau, dann mit vereinfachten Umlauten).
- Abhängigkeit: `produktzeile.js` nutzt `fmtNum`, das in `views/einkauf.js` steht. Das funktioniert, weil es erst zur Laufzeit aufgerufen wird.
- `productRow(v, extra, required, compact)` hat zwei Darstellungen. Normal hat jedes Feld eine Beschriftung (Einkaufsliste). Mit `compact` (Rezept-Editor) steht jede Zutat in einer Zeile (`.row.pz-compact`, Raster in `css/controls.css`), die Spaltenköpfe stehen einmal über der Liste (`.pz-head`). Die Notiz klappt per Knopf (`data-note-toggle`) auf und bleibt offen, solange eine Notiz drinsteht. Der Knopf ist dann hervorgehoben (`.has-note`). Das Feld `note` wird auch eingeklappt von `rowData` gelesen.
- Die Einkaufsliste kommt bereits nach Kategorien sortiert vom Server. `shopGroups` in `views/einkauf.js` fasst aufeinanderfolgende Zeilen mit gleicher Kategorie unter einer Überschrift zusammen (`.shop-group` in `components.css`).

## Nur-Lesen-Rolle

Nach jedem Rendern deaktiviert `renderView` in `app.js` alle `input`, `select`, `textarea` und `button` im Tab, außer sie tragen `data-allow-read` oder `data-goto` oder `data-meal`. Das ist die Oberflächensperre, die **echte Sperre** ist serverseitig (403 bei schreibenden Routen).

Neue Bedienelemente, die auch Lesende nutzen dürfen (Filter, Unterreiter, Dialog zum Ansehen, Teilen), brauchen `data-allow-read`. Alles andere wird automatisch gesperrt. Jede neue Funktion mit dem Lese-Link prüfen.

## Aktualisierung

In `core/refresh.js`:

- `setInterval(checkRevision, 3000)` fragt `GET /api/revision` ab, aber **nur** im aktiven Tab aus `LIVE_TABS` (`einkauf`, `wuensche`), wenn die Seite sichtbar ist. Ändert sich die Revision, wird neu gerendert.
- Beim Zurückkehren in den Tab (`visibilitychange`, `focus`) rendert `refreshIfIdle` einmal neu.
- `refreshIfIdle` ersetzt **nichts**, solange jemand etwas tut: im Tab Einstellungen nie, im Essen-Tab nicht während ein Rezept bearbeitet wird, nicht bei offenem Dialog oder `<details>`, nicht bei Fokus in einem Textfeld und nicht bei ungesicherter Eingabe (`hasUnsavedInput`). Neue Formulare und Bearbeiten-Modi müssen dazu passen.
- Das Scrollen bleibt erhalten.

## Gestaltung

- CSS in sechs Dateien, geladen in dieser Reihenfolge: `tokens.css` (Variablen für Farben, Abstände, Radien, Schriftgrößen), `layout.css` (Kopfzeile, Tabs, Seitenaufbau), `controls.css` (Eingabefelder, Buttons), `components.css` (Karten, Dialoge, Menü, Listen), `views.css` (Besonderheiten einzelner Tabs), `themes.css` (Farbschemata).
- **Nur Variablen verwenden**, keine festen Farben und Abstände in Komponenten. `--accent`, `--bg`, `--card`, `--ink`, `--muted`, `--line`, `--danger`, `--r`, `--r-lg`, `--gap`, `--h`.
- **Hell und dunkel:** automatisch über `prefers-color-scheme`, überschreibbar über `data-theme="light|dark"` am `<html>`. **Farbschemata** (`meer`, `beere`, `sonne`) über `data-palette`, jeweils mit hellen und dunklen Werten. Ein neues Schema braucht alle vier Fälle (hell, dunkel nach Gerät, hell fest, dunkel fest).
- **Mobil zuerst.** iPhone und iPad zoomen beim Antippen von Feldern unter 16 px Schrift, deshalb setzt `controls.css` dort 16 px. Bei schmalem Display blendet das CSS die Tab-Beschriftungen aus, das Icon bleibt. Der Text bleibt im DOM für Screenreader.
- Animationen respektieren `prefers-reduced-motion` (`components.css`).
- **Bedienkonzept:** Formulare zum Hinzufügen sind eingeklappt und per „+“ einblendbar. „Löschen“ steht nur im geöffneten Bearbeiten-Modus. „Abbrechen“ gibt es nur bei eingeblendeten Eingabefeldern.
- **Barrierefreiheit:** Icon-Buttons mit `aria-label`/`title`, Tabs als `role="tab"` mit `aria-selected`, Dialoge als `<dialog>`, Fokus sichtbar (`--focus`).

## PWA und Service Worker

- `manifest.webmanifest` und die Icons unter `static/media/` machen die Seite installierbar.
- `sw.js` hat **keine** Zugriffe auf `/api/`. Alle anderen GET-Anfragen laufen **zuerst über das Netz**, nur bei einem Netzfehler greift der Zwischenspeicher. Dadurch sieht man online immer den aktuellen Stand, und Daten werden nie gespeichert.
- Der Zwischenspeicher `CACHE` (`der-plan-shell-vNN`) wird beim Installieren mit der Liste `SHELL` gefüllt. Beim Aktivieren werden alte Zwischenspeicher gelöscht.

**Regeln für Änderungen an Dateien des Frontends:**

- Wird eine Datei **hinzugefügt, entfernt oder umbenannt**: `index.html` und die Liste `SHELL` in `sw.js` anpassen. Ein Eintrag in `SHELL`, den es nicht gibt, lässt die Installation des Service Workers scheitern (`addAll` bricht ab).
- Wird irgendeine Datei **inhaltlich geändert**: `CACHE` in `sw.js` hochzählen. Der Browser erkennt den Service Worker nur an Änderungen an `sw.js`. Ohne Zähler bleibt der Zwischenspeicher für den Offline-Fall alt.

## Siehe auch

- [Architektur](architecture.md)
- [API](api.md)
- [Tests und Release](tests-and-release.md)
