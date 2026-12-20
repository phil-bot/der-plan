# Zimmer

Der Tab **Zimmeraufteilung** verteilt die Teilnehmer auf die Betten der Unterkunft.

## Zimmer anlegen

Über das Plus legt man ein Zimmer an:

| Feld | Bedeutung |
|---|---|
| Name | Pflicht, bis 80 Zeichen (zum Beispiel „Dachboden“). |
| Betten | Anzahl der Betten, 1 bis 99. |

Der Stift an einer Zimmerkarte öffnet das Bearbeiten. Dort lässt sich das Zimmer ändern oder löschen.

## Betten vergeben

Jede Zimmerkarte zeigt, wie viele Betten frei sind („2 von 4 Plätzen frei“), und darunter ein Feld je Bett:

- **Freies Bett belegen:** Das **+** in einem freien Feld antippen und die Person wählen. Jeder Tipp belegt genau ein Bett. Hat eine Person noch mehrere Betten offen, steht die Zahl als Marke am Namen.
- **Bett freigeben:** Einen belegten Namen antippen. Das gibt ein Bett frei.

Über der ersten Karte steht **Ohne Bett** mit den Teilnehmern, für die noch Betten fehlen, und der Zahl der fehlenden Betten.

## Familien und Faktor

Wie viele Betten ein Teilnehmer braucht, ergibt sich aus dem [Faktor/Personen](participants-and-attendance.md#faktorpersonen), **aufgerundet**: Faktor 2,5 ergibt 3 Betten, ein Paar mit Faktor 2 braucht 2. Eine Familie lässt sich auf mehrere Zimmer verteilen, indem man ihren Namen mehrmals antippt. Teilnehmer mit Faktor 0 (Baby, Tier) belegen kein Bett.

## Regeln

- Niemand kann mehr Betten belegen, als er Plätze hat. Die App meldet sonst „mehr Betten als Personen“.
- **Überbelegung** eines Zimmers wird nur **markiert**, nicht verhindert: Verringert man die Bettenzahl eines schon belegten Zimmers, zeigt die Karte „Überbelegt um …“ als Fehlermarkierung.
- Löscht man ein Zimmer, werden die Belegungen mit gelöscht. Zimmer sind unabhängig von der [Anwesenheit](participants-and-attendance.md#anwesenheit): Die App prüft nicht, ob jemand an einem bestimmten Tag da ist.

## Siehe auch

- [Teilnehmer und Anwesenheit](participants-and-attendance.md)
- [Fahrgemeinschaften](rides.md): funktionieren nach demselben Prinzip mit Sitzplätzen
