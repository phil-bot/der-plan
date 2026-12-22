# Teilnehmer und Anwesenheit

Der Tab **Teilnehmer & Anwesenheit** pflegt die eine Teilnehmerliste der Veranstaltung. Sie wird überall verwendet: bei [Kosten](costs.md), im [Essensplan](meals-and-shopping.md) (wer kocht), in den [Listen](lists.md) (wer bringt es mit), bei [Zimmern](rooms.md) und [Fahrten](rides.md).

## Teilnehmer

Ein Teilnehmer ist eine Person **oder eine ganze Familie**. Jeder Eintrag hat:

| Feld | Bedeutung |
|---|---|
| Name | Pflicht, bis 80 Zeichen, innerhalb der Veranstaltung eindeutig. |
| Gruppe | Optional. Siehe unten. |
| Faktor/Personen | Gewicht des Eintrags, Standard 1. |

Neue Teilnehmer legt man über das Plus an. Gibt es die Kostenkategorie „Fahrtkosten“, sind sie dort automatisch beteiligt. Das Formular bleibt danach offen, damit man mehrere Personen nacheinander eintragen kann. Der Stift öffnet das Bearbeiten, dort steht auch das Entfernen.

### Faktor/Personen

Der Faktor steht für „wie viele Erwachsene zählt dieser Eintrag“. Er reicht von 0 bis 9 in Schritten von 0,25. Im Dialog gibt es Voreinstellungen:

| Wert | Bezeichnung |
|---|---|
| 0 | Baby/Tier (nur zählen) |
| 0,25 / 0,5 / 0,75 | Kleinkind / Kind / Jugendlich |
| 1 / 2 | Erwachsen / Paar |
| 2,5 / 3 / 3,5 | Familie |
| 4 / 5 | Großfamilie |

Wofür der Faktor gilt:

- **Kosten:** Der Anteil wird mit dem Faktor gewichtet. Ein Kind mit 0,5 zahlt halb so viel wie ein Erwachsener.
- **Essensmengen:** In den Rezepten zählt die Summe der Faktoren der Mitessenden.
- **Betten und Autoplätze:** Hier wird **aufgerundet** (2,5 ergibt 3 Plätze).
- **Faktor 0:** Der Eintrag wird nur aufgezählt und fließt in keine Berechnung ein: kein Kostenanteil, keine Mengen, keine Betten, keine Plätze. Er zählt auch nicht in der Zeile „Anwesend“ des Kalenders.

### Gruppen

Die Gruppe fasst Teilnehmer zusammen, die zusammengehören (zum Beispiel „Anna & Ben“). Sie wirkt in den Auswahlfeldern **Wer kocht?** und **Wer bringt es mit?**:

- Teilnehmer **mit** Gruppe erscheinen dort nur über ihre Gruppe, nicht einzeln.
- Teilnehmer **ohne** Gruppe erscheinen einzeln.

Bei Kosten, Anwesenheit, Zimmern und Fahrten zählt weiterhin jeder Teilnehmer einzeln.

### Entfernen

Ein Teilnehmer lässt sich nicht entfernen, solange er

- Ausgaben als Zahlende Person hat (erst die Ausgaben löschen), oder
- Fahrer einer Fahrt mit Kosten ist (erst die Kosten der Fahrt entfernen oder die Fahrt ändern).

Beim Entfernen verschwindet der Teilnehmer aus den Auswahlen der Kostenkategorien, aus der Anwesenheit sowie aus Zimmern und Mitfahrten. Fahrten, bei denen er Fahrer ist (ohne Kosten), werden mit entfernt. Bei Gerichten und Listeneinträgen fällt die Zuordnung weg.

## Anwesenheit

Der Kalender zeigt die Teilnehmer untereinander und die Tage nebeneinander. Voraussetzung ist ein Zeitraum der Veranstaltung. Ohne Zeitraum erscheint ein Hinweis mit Sprung zu den Einstellungen. Es werden höchstens 62 Tage angezeigt.

- Ein Tippen auf ein Feld schaltet die Anwesenheit des Tages um (Haken).
- Die letzte Zeile **Anwesend** zeigt, wie viele Teilnehmer an jedem Tag da sind (ohne Faktor 0).
- Anwesenheit lässt sich nur für Tage innerhalb des Zeitraums eintragen. Ein Zeitraum lässt sich nicht so ändern, dass eingetragene Anwesenheiten oder Essen herausfallen: Diese zuerst entfernen.

### Ankunft und Abreise

Am **ersten** Anwesenheitstag einer Person steht vor dem Haken eine Uhr für die **Ankunft**, am **letzten** Tag dahinter eine Uhr für die **Abreise**. Ein Tippen darauf öffnet einen Dialog zur Uhrzeit. „Zeit löschen“ entfernt sie wieder.

Die Uhrzeiten bestimmen, bei welchen Mahlzeiten jemand mitgezählt wird (Regeln siehe [Essen und Einkauf](meals-and-shopping.md#wer-isst-mit)). Die [Kosten](costs.md) rechnen weiter in ganzen Anwesenheitstagen und ignorieren die Uhrzeiten.

## Siehe auch

- [Kosten](costs.md)
- [Essen und Einkauf](meals-and-shopping.md)
- [Zimmer](rooms.md), [Fahrgemeinschaften](rides.md)
