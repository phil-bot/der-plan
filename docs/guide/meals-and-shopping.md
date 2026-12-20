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
| Zutaten | Menge, Einheit und Name (bis zu 100 Zutaten). Die Menge darf leer sein. |
| Link | Optional, muss mit `http://` oder `https://` beginnen. |
| Beschreibung | Optional. Einfaches Markdown wird dargestellt (Überschriften mit `#`, Listen, **fett**, *kursiv*, `Code`, Links). |

Ein Rezept lässt sich beliebig oft im Essensplan verwenden. Änderungen am Rezept wirken auf alle Gerichte, die es nutzen.

### Mengen hochrechnen

Die Menge einer Zutat für ein Gericht ergibt sich aus:

> Menge im Rezept × Summe der Faktoren der Mitessenden ÷ „Für Personen“ des Rezepts

Beispiel: Ein Rezept für 4 Personen mit 400 g Nudeln, gekocht für 6 Mitessende mit Faktor 1, braucht 600 g.

Die Anzeige rundet sinnvoll: Gramm, Milliliter, „Stück“ und „Pck.“ werden aufgerundet. Ab 1000 g wird in kg, ab 1000 ml in l umgerechnet.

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

1. **Eigene Artikel:** Man trägt Artikel mit optionaler Notiz oder Menge direkt ein. Der Stift öffnet das Bearbeiten (dort auch Löschen). Artikel, die zu einem Gericht gehören, tragen den Hinweis „aus Essen“.
2. **Zutaten aus Rezepten:** Sie entstehen automatisch aus allen Gerichten mit Rezept. Gleiche Zutaten (gleicher Name und gleiche Einheit) werden **zusammengezählt**, und der Hinweis „aus Rezept“ nennt die beteiligten Rezepte. Kilogramm und Liter werden dafür in Gramm und Milliliter umgerechnet. Esslöffel (EL) und Teelöffel (TL) werden für bekannte Zutaten wie Mehl, Zucker oder Öl in Gramm oder Milliliter umgerechnet, damit sie sich mit anderen Angaben zusammenzählen lassen.

Zum Abhaken tippt man das Kästchen an. Erledigte Einträge rutschen nach unten. Bei Rezept-Zutaten gilt der Haken nur, solange die Menge nicht steigt: Wächst die benötigte Menge (zum Beispiel weil jemand später abreist), wird der Haken entfernt, damit nichts vergessen wird. Ist die Anwesenheit noch nicht eingetragen, steht bei der Zutat „Menge unvollständig, Anwesenheit fehlt“.

Die Einkaufsliste wird bei Änderungen anderer Personen automatisch aktualisiert (alle 3 Sekunden, siehe [Seitenmenü und App](app-and-menu.md#aktualisierung)).

## Siehe auch

- [Teilnehmer und Anwesenheit](participants-and-attendance.md): Faktor, Ankunft und Abreise
- [Listen](lists.md): Packlisten und Wünsche
