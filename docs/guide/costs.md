# Kosten

Der Tab **Kosten** verteilt die gemeinsamen Ausgaben fair auf die Teilnehmer und zeigt, wer wem wie viel überweisen muss.

Zuerst müssen unter [Teilnehmer & Anwesenheit](participants-and-attendance.md) die Teilnehmer angelegt sein.

## Kategorien

Eine Kategorie (zum Beispiel „Haus und Verpflegung“ oder „Bier“) legt fest, **wer an den Ausgaben beteiligt ist** und **wie verteilt wird**. Neue Kategorien legt man über das Plus im Abschnitt „Kategorien und Verteilung“ an.

- **Teilnehmer wählen:** Die Namen unter der Kategorie antippen. Hervorgehobene Namen sind beteiligt. Die Auswahl gilt für alle Ausgaben der Kategorie und wird sofort gespeichert.
- **Verteilung** (Auswahlfeld an der Kategorie):
  - *Alle Ausgewählten teilen gleich*: Jeder Beteiligte zahlt nach seinem Faktor. Ein Kind mit Faktor 0,5 zahlt halb so viel wie ein Erwachsener.
  - *Nach Anwesenheitstagen*: Gewicht ist Faktor × Anzahl der Anwesenheitstage. Wer länger bleibt, zahlt mehr. Hat in der Kategorie niemand einen eingetragenen Anwesenheitstag, wird wie bei „teilen gleich“ nach Faktor geteilt.
- **Umbenennen und Löschen:** über den Stift. Eine Kategorie mit Ausgaben lässt sich nicht löschen, erst die Ausgaben löschen.
- Eine Kategorie ohne ausgewählte Teilnehmer verteilt nichts. Die App weist darauf hin.

Betrifft eine Ausgabe nur einige Personen (zum Beispiel nur einen Tag), legt man dafür eine eigene Kategorie an oder wählt in der Kategorie nur diese Personen an.

## Ausgaben

Über das Plus im Abschnitt „Ausgaben“ trägt man eine Ausgabe ein:

| Feld | Bedeutung |
|---|---|
| Kategorie | Bestimmt Beteiligte und Verteilung. |
| Beschreibung | Pflicht, bis 200 Zeichen. |
| Betrag (€) | Mit Komma oder Punkt. |
| Bezahlt von | Wer das Geld ausgelegt hat. |
| Datum | Optional, sonst heute. |

Der Stift an einer Ausgabe öffnet das Bearbeiten, dort lässt sie sich auch löschen.

## Ausgleich und Salden

- **Salden:** gezahlt minus eigener Anteil. Positiv heißt, die Person bekommt Geld. Negativ heißt, sie schuldet.
- **Ausgleich:** eine Liste von Überweisungen („A zahlt an B“), die alle Salden auf null bringt. Die App versucht, mit möglichst wenigen Überweisungen auszukommen.
- Beträge werden in ganzen Cent gerechnet. Rest-Cent werden verteilt, sodass die Summe immer genau stimmt.
- **„… nicht verteilt“:** Erscheint dieser Hinweis, gibt es Ausgaben, die niemandem zugeordnet werden konnten. Das passiert, wenn in der Kategorie niemand ausgewählt ist oder alle Beteiligten Faktor 0 haben. Solche Ausgaben bleiben außerhalb der Salden.

## Fahrtkosten

Fahrtkosten gehören zu einer [Fahrgemeinschaft](rides.md) und werden hier eingetragen:

1. Im Ausgabenformular die Kategorie **Fahrtkosten** wählen.
2. Unter **Fahrt** die gewünschte Fahrt wählen. Es stehen nur Fahrten ohne Kosten zur Auswahl.
3. Betrag eintragen und unter **Verteilen auf** wählen:
   - *Insassen inkl. Fahrer*: Die Kosten tragen alle, die im Auto sitzen, inklusive Fahrer. Ist eine Familie auf mehrere Autos verteilt, zahlt sie in jedem Auto anteilig nach der Zahl der mitfahrenden Personen.
   - *alle Teilnehmer*: Die Kosten werden auf alle nach Faktor umgelegt.

Der **Fahrer ist der Zahler**. Fahrer, Beschreibung und Datum gibt man nicht an. Die Fahrt erscheint danach in der Ausgabenliste („Fahrtkosten, auf die Insassen verteilt“). Der Stift ändert Betrag und Verteilung, „Kosten entfernen“ nimmt die Kosten zurück, die Fahrt bleibt bestehen.

Wählt man „Fahrtkosten“ **ohne** Fahrt, entsteht eine normale Ausgabe in der automatisch angelegten Kategorie „Fahrtkosten“, an der alle Teilnehmer beteiligt sind. Später angelegte Teilnehmer kommen automatisch dazu.

## Siehe auch

- [Teilnehmer und Anwesenheit](participants-and-attendance.md): Faktor und Anwesenheitstage
- [Fahrgemeinschaften](rides.md)
