"""Kostenlogik: Ausgaben pro Kategorie auf Teilnehmer umlegen und Ausgleich berechnen.

Beträge werden in Cent (ganzzahlig) gerechnet. Jeder Teilnehmer zählt mit seinem Faktor. Verteilung pro Kategorie (presence_mode):
  'none'          alle ausgewählten Teilnehmer teilen gleichmäßig
  'presence_days' jeder zahlt pro Anwesenheitstag denselben Anteil (wer länger bleibt, zahlt mehr)
"""
import json


def split_share(amount_cents, participants):
    """Gleichmäßige Aufteilung. Rest-Cent gehen an die ersten Teilnehmer, damit die Summe stimmt."""
    n = len(participants)
    if n == 0:
        return {}
    base = amount_cents // n
    shares = {pid: base for pid in participants}
    for pid in participants[:amount_cents - base * n]:
        shares[pid] += 1
    return shares


def weighted_share(amount_cents, weights):
    """Aufteilung nach Gewichten (z. B. Anwesenheitstage). Rest-Cent gehen an die größten Gewichte."""
    total = sum(weights.values())
    if total <= 0:
        return {}
    shares = {pid: amount_cents * n // total for pid, n in weights.items()}
    rest = amount_cents - sum(shares.values())
    for pid in sorted(weights, key=lambda k: -weights[k]):
        if rest <= 0:
            break
        if weights[pid] > 0:
            shares[pid] += 1
            rest -= 1
    return shares


def expense_shares(e, cat, presence, factors=None):
    """presence: {pid: set(YYYY-MM-DD)}. Liefert {pid: anteil_cent} für eine Ausgabe.

    Ein Tag, an dem jemand nicht dabei ist, wird über die Auswahl der Teilnehmer gesteuert:
    einfach die Person bei der Kategorie nicht anwählen.
    """
    parts = cat["participants"]
    factors = factors or {}
    base = {p: round(factors.get(p, 1) * 100) for p in parts}
    weights = base
    if (cat.get("presence_mode") or "none") == "presence_days":
        by_days = {p: base[p] * len(presence.get(p, set())) for p in parts}
        if sum(by_days.values()) > 0:
            weights = by_days
    return weighted_share(e["amount_cents"], weights)


def balances(persons, categories, expenses, presence=None, factors=None):
    """Ergebnis: {person_id: saldo_cent}. Positiv = bekommt Geld, negativ = schuldet."""
    presence = presence or {}
    bal = {pid: 0 for pid in persons}
    for e in expenses:
        cat = categories[e["category_id"]]
        shares = expense_shares(e, cat, presence, factors)
        if not shares:  # niemand zählt (alle Faktor 0): Ausgabe bleibt außen vor
            continue
        bal[e["payer_id"]] = bal.get(e["payer_id"], 0) + e["amount_cents"]
        for pid, share in shares.items():
            bal[pid] = bal.get(pid, 0) - share
    return bal


def settle(bal):
    """Minimale Ausgleichszahlungen (greedy). Liste von {'from', 'to', 'amount_cents'}."""
    creditors = sorted([[p, v] for p, v in bal.items() if v > 0], key=lambda x: -x[1])
    debtors = sorted([[p, -v] for p, v in bal.items() if v < 0], key=lambda x: -x[1])
    transfers = []
    i = j = 0
    while i < len(debtors) and j < len(creditors):
        pay = min(debtors[i][1], creditors[j][1])
        if pay > 0:
            transfers.append({"from": debtors[i][0], "to": creditors[j][0], "amount_cents": pay})
        debtors[i][1] -= pay
        creditors[j][1] -= pay
        if debtors[i][1] == 0:
            i += 1
        if creditors[j][1] == 0:
            j += 1
    return transfers


def participants_json(value):
    return json.dumps(sorted(set(value)))
