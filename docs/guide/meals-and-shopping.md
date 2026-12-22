# Essen und Einkauf

Drei Tabs hängen eng zusammen: **Essen** (Essensplan und Rezepte), **Einkauf** (die Einkaufsliste) und die [Anwesenheit](participants-and-attendance.md), aus der die Mengen berechnet werden.

## Essensplan

Der Essensplan ist ein Kalender: Tage untereinander, Mahlzeiten nebeneinander (Morgens, Mittags, Kuchen, Abends). Er braucht den Zeitraum der Veranstaltung (Einstellungen).

- Ein Tipp auf das **+** in einem Feld legt ein neues Gericht an, ein Tipp auf ein Gericht öffnet den Dialog zum Bearbeiten.
- Im Dialog stehen **Tag** und **Mahlzeit**, **Rezept** (oder freier Name des Gerichts), **Wer kocht?** und **Notizen**.
- Wählt man ein Rezept, wird dessen Name übernommen. Im Dialog erscheinen die Zutaten mit den hochgerechneten Mengen.
- Wer kocht, lässt sich als Person oder (bei Teilnehmern mit [Gruppe](participants-and-attendance.md#gruppen)) als Gruppe wählen.
- In den Notizen werden Links (`https://…`) als anklickbare Verweise dargestellt.
- Mit dem Lese-Link lassen sich Gerichte ansehen, aber nicht ändern.

## Rezepte

Rezepte legt man unter **Essen** an. Ein Rezept hat:

| Feld | Bedeutung |
|---|---|
| Name | Pflicht, innerhalb der Veranstaltung eindeutig. |
| Für Personen | Für wie viele Personen die Zutatenmengen gelten. |
| Zutaten | Produkt, Menge, Einheit und Notiz (bis zu 100 Zutaten). Das Produkt muss im [Katalog](#katalog) stehen, die Einheit muss zum Produkt passen. Menge und Notiz dürfen leer sein. Die Notiz („gesiebt“, „fein gewürfelt“) erscheint beim Gericht und in der Einkaufsliste. Im Editor steht jede Zutat in einer Zeile; die Notiz klappt man mit dem Notiz-Symbol neben dem Papierkorb auf (das Symbol ist hervorgehoben, wenn eine Notiz drinsteht). |
| Link | Optional, muss mit `http://` oder `https://` beginnen. |
| Beschreibung | Optional. Einfaches Markdown wird dargestellt (Überschriften mit `#`, Listen, **fett**, *kursiv*, `Code`, Links). |

Ein Rezept lässt sich beliebig oft im Essensplan verwenden. Änderungen am Rezept wirken auf alle Gerichte, die es nutzen.

### Mengen hochrechnen

Die Menge einer Zutat für ein Gericht ergibt sich aus:

> Menge im Rezept × Summe der Faktoren der Mitessenden ÷ „Für Personen“ des Rezepts

Beispiel: Ein Rezept für 4 Personen mit 400 g Nudeln, gekocht für 6 Mitessende mit Faktor 1, braucht 600 g.

Die Anzeige rundet sinnvoll: Gramm, Milliliter, „Stück“ und „Pck.“ werden aufgerundet. Ab 1000 g wird in kg, ab 1000 ml in l umgerechnet.

### Katalog

Zutaten und Einkaufsartikel stammen aus einem Produktkatalog (`app/supermarkt.json`). Er legt für jedes Produkt Name, Supermarkt-Abteilung und Einheit fest und enthält Angaben zum Umrechnen.

- Beim Tippen schlägt die App Produkte aus dem Katalog vor. Ein Name, der nicht im Katalog steht, wird nicht gespeichert (Meldung „steht nicht im Katalog“). Das gilt auch für Artikel in der Einkaufsliste.
- Geläufige andere Namen werden erkannt („Sprudel“ findet „Mineralwasser“).
- Auch Mehrzahl und Einzahl werden erkannt („Zwiebeln“ findet „Zwiebel“, „Ei“ findet „Eier“). Gespeichert wird immer die Schreibweise des Katalogs.
- **Eine Eingabezeile für alles:** Rezept-Editor und Einkaufsliste benutzen dieselbe Zeile: Produkt, Menge, Einheit, Notiz. Im Rezept-Editor ist sie kompakt (eine Zeile, Notiz zum Aufklappen), weil dort viele Zutaten gleichzeitig offen sind.
- **Einheiten je Produkt:** Die Auswahl zeigt nur die Einheiten, die der Katalog für das gewählte Produkt vorsieht, die erste ist die Vorgabe. Bei Mehl sind das zum Beispiel g, kg, EL, TL und Tasse, „150 Stangen Mehl“ geht also nicht. Der Server prüft das beim Speichern und nennt die möglichen Einheiten. Ohne Menge entfällt die Einheit. Eine leere Einheit zählt als Stück, wenn Stück für das Produkt erlaubt ist.
- Steht im Katalog bei einem Produkt keine Liste, gilt eine Automatik: die Einheit des Produkts samt kg oder l, Stück mit Stückgewicht und Volumen (ml, l, EL, TL, Tasse) mit Dichte.
- **Bestehende Daten bleiben erhalten:** Zutaten und Artikel, die schon vor dem Katalog gespeichert wurden, dürfen unverändert bleiben, auch wenn sie dort fehlen. Sie erscheinen in der Einkaufsliste unter „Nicht im Katalog“. Ändert man Produkt oder Einheit, gilt wieder der Katalog. Beim Import wird nichts geprüft.
- Fehlt ein Produkt, muss es im Katalog ergänzt werden (siehe [Produktkatalog erweitern](../operations/maintenance-and-cli.md#produktkatalog-erweitern)).

### Wer isst mit?

Mitessende sind die Teilnehmer, die an dem Tag [anwesend](participants-and-attendance.md#anwesenheit) sind, gewichtet mit ihrem Faktor (Faktor 0 zählt nicht). Dazu kommen die Uhrzeiten:

- **Ankunft** (am ersten Anwesenheitstag): Wer **bis einschließlich** zur Uhrzeit der Mahlzeit angekommen ist, isst mit.
- **Abreise** (am letzten Anwesenheitstag): Wer **zu** dieser Uhrzeit oder davor abreist, isst nicht mehr mit.
- Ohne eingetragene Uhrzeit ist jemand den ganzen Tag dabei.

Standardzeiten der Mahlzeiten: Morgens 08:00, Mittags 12:30, Kuchen 15:30, Abends 18:30. Sie lassen sich unter Einstellungen im Abschnitt **Zeiten der Mahlzeiten** je Veranstaltung ändern. Die Zeiten müssen in der Reihenfolge Morgens, Mittags, Kuchen, Abends aufeinander folgen. „Standard“ setzt sie zurück. Die Zeiten sind Teil des Exports.

Sonderfälle:

- Ist an einem Tag noch niemand als anwesend eingetragen, zeigt das Gericht keine Mengen („Trage zuerst die Anwesenheit ein“).
- Ist zu einer Mahlzeit niemand da (wegen Ankunft oder Abreise), wird dafür nichts eingekauft.

## Einkaufsliste

Die Einkaufsliste besteht aus zwei Teilen, die zusammen angezeigt werden:

1. **Eigene Artikel:** Produkt aus dem Katalog, optional Menge, Einheit und Notiz. Jeder eigene Artikel wird einzeln gespeichert und lässt sich einzeln ändern und löschen. Beim Umstieg auf die neuen Felder wurden alte Notizen wie „500 g“ oder „6“ einmalig in Menge und Einheit übernommen, wenn das Produkt im Katalog steht und die Einheit passt. Andere Notizen („2 Kisten“) blieben Notiz. Der Stift öffnet das Bearbeiten (dort auch Löschen). Artikel, die zu einem Gericht gehören, tragen den Hinweis „aus Essen“.
2. **Zutaten aus Rezepten:** Sie entstehen automatisch aus allen Gerichten mit Rezept. Gleiche Zutaten (gleicher Name und gleiche Einheit) werden **zusammengezählt**, und der Hinweis „aus Rezept“ nennt die beteiligten Rezepte. Dazu werden alle Mengen in die Einheit des Produkts im [Katalog](#katalog) umgerechnet (Gramm, Milliliter oder Stück): Kilogramm und Liter, Löffel, Tassen, Dosen und so weiter. Von Volumen auf Gewicht rechnet die App mit der Dichte des Produkts, von Stück auf Gewicht mit dem Stückgewicht. Beispiel: 1 EL Mehl, 200 g Mehl und 0,5 kg Mehl ergeben 709 g Mehl, 2 Zwiebeln und 100 g Zwiebel ergeben 4 Stück (aufgerundet). Dosen, Gläser und Packungen zählen mit der Größe des jeweiligen Produkts, bei abgegossener Ware mit dem Abtropfgewicht. Hat ein Produkt eine eigene Dosen- oder Glasgröße, steht die ungefähre Anzahl dahinter (aufgerundet, wenn sonst mehr als 10 % fehlen würden), zum Beispiel „500 g (≈ 2 Dosen)“. Lässt sich eine Angabe nicht umrechnen (zum Beispiel Stück bei einem Produkt ohne Stückgewicht), bleibt sie als eigene Zeile stehen.

   Die ganze Liste ist nach den **Abteilungen des Supermarkts** gruppiert (Obst und Gemüse, Backwaren, Kühlregal und so weiter, in dieser Reihenfolge). Erledigte Einträge stehen in ihrer Gruppe unten. Eigene Artikel sortieren sich über ihren Namen in dieselben Gruppen ein, Einträge ohne Katalog-Treffer stehen am Ende.

Die Ansicht hat zwei Karten: oben Überschrift und Unterreiter, unten das Hinzufügen (nicht beim Lese-Link) und die Artikel. Oben stehen die **Unterreiter**: „Alle“ (vorausgewählt) und je einer für jede Abteilung, in der Artikel stehen. Die Zahl nennt nur die offenen Artikel. Die untere Karte trägt als Titel die Auswahl („Alle Artikel“ oder die Abteilung), hinzugefügt wird im Feld **Was fehlt noch?**. Die Auswahl bleibt beim Hinzufügen und beim automatischen Aktualisieren stehen. Wird die gewählte Abteilung leer, zeigt die Liste wieder „Alle“.

**Gleiche Produkte** (eigene Artikel und Rezept-Zutaten) erscheinen als eine Zeile mit der Summe, etwa „Passierte Tomaten · 1,2 kg · 3 Posten“. Antippen klappt die Einzelposten mit Herkunft und Notiz auf. Der Haken an der Zeile gilt für alle Posten. Offene und erledigte Posten werden getrennt summiert. Lassen sich Mengen nicht umrechnen, stehen sie nebeneinander („500 g + 2 Bund“).

Zum Abhaken tippt man das Kästchen an. Erledigte Einträge rutschen nach unten. Bei Rezept-Zutaten gilt der Haken nur, solange die Menge nicht steigt: Wächst die benötigte Menge (zum Beispiel weil jemand später abreist), wird der Haken entfernt, damit nichts vergessen wird. Ist die Anwesenheit noch nicht eingetragen, steht bei der Zutat „Menge unvollständig, Anwesenheit fehlt“.

Die Einkaufsliste wird bei Änderungen anderer Personen automatisch aktualisiert (alle 3 Sekunden, siehe [Seitenmenü und App](app-and-menu.md#aktualisierung)).

## Siehe auch

- [Teilnehmer und Anwesenheit](participants-and-attendance.md): Faktor, Ankunft und Abreise
- [Listen](lists.md): Packlisten und Wünsche
