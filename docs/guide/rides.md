# Fahrgemeinschaften

Der Tab **Fahrgemeinschaften** plant, wer mit wem fährt, und verteilt auf Wunsch die Fahrtkosten.

## Fahrt anlegen

Über das Plus legt man eine Fahrt an. Jede Fahrt ist ein Auto mit einer Richtung:

| Feld | Bedeutung |
|---|---|
| Fahrer | Ein Teilnehmer. Der Fahrer ist später der Zahler der Fahrtkosten. |
| Richtung | **Hin** (Hinfahrt) oder **Rück** (Rückfahrt). |
| Abfahrtsort | Optional, bis 120 Zeichen. |
| Zeit | Optional, freier Text bis 40 Zeichen, zum Beispiel „Di 14:00“. |
| Freie Plätze | Anzahl der Plätze für **Mitfahrer**, 0 bis 60. Der Fahrer zählt nicht mit. |

Die Karte heißt zum Beispiel „Hinfahrt mit Anna, Köln, Di 14:00“. Der Stift öffnet das Bearbeiten, dort lässt sich die Fahrt auch löschen.

## Plätze vergeben

Wie bei den [Zimmern](rooms.md#betten-vergeben): das **+** in einem freien Feld antippen und die Person wählen (je Tipp ein Platz). Einen belegten Namen antippen gibt den Platz frei.

- Der Fahrer sitzt automatisch im Auto und kann nicht noch einmal als Mitfahrer eingetragen werden.
- Pro Richtung braucht ein Teilnehmer so viele Plätze, wie sein [Faktor](participants-and-attendance.md#faktorpersonen) aufgerundet ergibt (Faktor 2,5 ergibt 3). Eine Familie kann sich auf mehrere Autos verteilen. Teilnehmer mit Faktor 0 belegen keinen Platz.
- Fährt ein Teilnehmer selbst, ist ein Platz seiner Familie auf dieser Strecke bereits durch ihn belegt.
- Pro Richtung wird geplant: Dieselbe Person kann auf der Hinfahrt in einem Auto sitzen und auf der Rückfahrt in einem anderen.
- Autos lassen sich **nicht überbuchen**. Die App meldet „Nicht genug freie Plätze in diesem Auto“ beziehungsweise „auf dieser Strecke schon verplant“.

Über den Karten steht je Richtung **Ohne Platz (Hinfahrt / Rückfahrt)** mit den Teilnehmern, die noch keinen Platz haben, und der Zahl der fehlenden Plätze. Fahrer gelten als versorgt.

## Fahrtkosten

Die Kosten einer Fahrt trägt man im Tab [Kosten](costs.md#fahrtkosten) ein: Kategorie „Fahrtkosten“, dann die Fahrt wählen und den Betrag angeben. Dort wählt man auch, wie verteilt wird:

- **Insassen inkl. Fahrer**: Die Kosten tragen die Personen im Auto, inklusive Fahrer. Sitzt nur ein Teil einer Familie im Auto, zahlt die Familie anteilig nach der Zahl der mitfahrenden Personen. Die eigene Familie des Fahrers zählt als mitfahrend, soweit sie nicht in anderen Autos eingetragen ist.
- **alle Teilnehmer**: Die Kosten werden nach Faktor auf alle umgelegt.

Der Fahrer ist der Zahler und bekommt den Betrag über den Ausgleich zurück. Die Fahrt erscheint danach in der Ausgabenliste des Kosten-Tabs und lässt sich dort ändern oder von den Kosten befreien. Ein Teilnehmer, der Fahrer einer Fahrt mit Kosten ist, lässt sich erst entfernen, wenn die Kosten der Fahrt entfernt sind.

## Siehe auch

- [Kosten](costs.md)
- [Teilnehmer und Anwesenheit](participants-and-attendance.md)
- [Zimmer](rooms.md)
