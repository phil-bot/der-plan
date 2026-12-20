"""Rezepte: Mengen auf die Anwesenden hochrechnen und über alle Essen zusammenzählen."""
import math

from app.db import get_meal_times

BASE = {"kg": ("g", 1000), "l": ("ml", 1000)}


def meal_persons(conn, eid):
    """{Tag: {Mahlzeit: Summe der Faktoren der Mitessenden}}. Tage ohne Anwesenheit fehlen.

    Die Ankunft gilt am ersten, die Abreise am letzten Anwesenheitstag der Person. Wer bis einschließlich
    zur Uhrzeit der Mahlzeit ankommt, isst mit. Wer zur Uhrzeit der Mahlzeit oder davor abreist, nicht mehr.
    Ohne eingetragene Uhrzeit ist die Person ganztägig dabei.
    """
    times = get_meal_times(conn, eid)
    rows = conn.execute(
        "SELECT pr.participant_id AS pid, pr.day, pr.time_from, pr.time_to, pa.factor FROM presence pr "
        "JOIN participants pa ON pa.id = pr.participant_id WHERE pr.event_id = ? AND pa.factor > 0 "
        "ORDER BY pr.day", (eid,)).fetchall()
    span = {}
    for r in rows:
        first, last = span.get(r["pid"], (r["day"], r["day"]))
        span[r["pid"]] = (min(first, r["day"]), max(last, r["day"]))
    out = {}
    for r in rows:
        first, last = span[r["pid"]]
        day = out.setdefault(r["day"], {slot: 0.0 for slot in times})
        for slot, t in times.items():
            if r["day"] == first and r["time_from"] and r["time_from"] > t:
                continue
            if r["day"] == last and r["time_to"] and r["time_to"] <= t:
                continue
            day[slot] += r["factor"]
    return out


def recipes_list(conn, eid):
    out = [dict(r) for r in conn.execute(
        "SELECT id, name, persons, link, details FROM recipes WHERE event_id = ? ORDER BY name", (eid,))]
    for r in out:
        r["items"] = [dict(i) for i in conn.execute(
            "SELECT amount, unit, name FROM recipe_items WHERE recipe_id = ? ORDER BY id", (r["id"],))]
    return out


def scaled(recipe, persons):
    """Zutaten für persons. Ohne Anwesenheit (None) bleibt die Menge offen."""
    out = []
    for i in recipe["items"]:
        amount = None
        if i["amount"] is not None and persons is not None:
            amount = i["amount"] * persons / recipe["persons"]
        out.append({"name": i["name"], "unit": i["unit"], "amount": amount})
    return out


def amount_text(amount, unit):
    if amount is None or amount <= 0:
        return ""
    if unit in ("g", "ml") and amount >= 1000:
        amount, unit, digits = amount / 1000, {"g": "kg", "ml": "l"}[unit], 2
    elif unit in ("g", "ml", "", "Stück", "Pck."):
        amount, digits = math.ceil(amount - 1e-9), 0
    else:
        digits = 1
    s = f"{amount:.{digits}f}"
    if "." in s:
        s = s.rstrip("0").rstrip(".")
    return f"{s.replace('.', ',')} {unit}".strip()


SPOONS = {"el": 15, "tl": 5}  # ml je Löffel
# Namensende -> (Einheit, je EL, je TL), gestrichene Löffel, Richtwerte (u. a. ichkoche.at).
# Spezielle Einträge stehen vor allgemeinen (Puderzucker vor Zucker).
SPOON_FOODS = (
    ("puderzucker", "g", 10, 3), ("staubzucker", "g", 10, 3), ("zucker", "g", 12, 4),
    ("salz", "g", 12, 5), ("backpulver", "g", 10, 5), ("natron", "g", 10, 5),
    ("stärke", "g", 9, 3), ("mehl", "g", 10, 3), ("kakao", "g", 5, 3), ("kakaopulver", "g", 5, 3),
    ("honig", "g", 18, 6), ("marmelade", "g", 20, 7), ("butter", "g", 15, 5),
    ("margarine", "g", 15, 5), ("senf", "g", 15, 5), ("semmelbrösel", "g", 5, 2),
    ("paniermehl", "g", 5, 2), ("öl", "ml", 15, 5), ("essig", "ml", 15, 5), ("milch", "ml", 15, 5),
)


def spoon_amount(name, spoon, weighed):
    """(Einheit, Menge je Löffel) für eine Zutat; spoon ist "el" oder "tl"."""
    name = name.strip().casefold()
    for end, unit, el, tl in SPOON_FOODS:
        if name.endswith(end):
            per = el if spoon == "el" else tl
            # Flüssigkeit, die im selben Plan gewogen wird: eine Zeile in g
            return ("g" if unit == "ml" and name in weighed else unit), per
    return ("g" if name in weighed else "ml"), SPOONS[spoon]


def shopping_ingredients(conn, eid):
    """Eine Zeile je Zutat und Einheit. Der Haken gilt nur, solange die Menge nicht gestiegen ist."""
    recipes = {r["id"]: r for r in recipes_list(conn, eid)}
    persons = meal_persons(conn, eid)
    checks = {r["key"]: r["amount"] for r in conn.execute(
        "SELECT key, amount FROM shopping_checks WHERE event_id = ?", (eid,))}
    lines = {}
    # Zutaten, die auch in g oder kg angegeben sind
    weighed = {i["name"].casefold() for r in recipes.values() for i in r["items"] if i["unit"] in ("g", "kg")}
    for m in conn.execute("SELECT day, slot, recipe_id FROM meals WHERE event_id = ? AND recipe_id IS NOT NULL "
                          "ORDER BY day, id", (eid,)).fetchall():
        recipe = recipes[m["recipe_id"]]
        n = persons.get(m["day"], {}).get(m["slot"])
        if n == 0:  # zu dieser Mahlzeit ist niemand da (Ankunft später oder Abreise früher)
            continue
        for i in scaled(recipe, n):
            unit, mult = BASE.get(i["unit"], (i["unit"], 1))
            spoon = i["unit"].strip().lower()
            if spoon in SPOONS:
                unit, mult = spoon_amount(i["name"], spoon, weighed)
            key = f"{i['name'].casefold()}|{unit}"
            line = lines.setdefault(key, {"key": key, "name": i["name"], "unit": unit, "amount": 0.0,
                                          "open": False, "from": []})
            if i["amount"] is not None:
                line["amount"] += i["amount"] * mult
            elif n is None:
                line["open"] = True
            if recipe["name"] not in line["from"]:
                line["from"].append(recipe["name"])
    for line in lines.values():
        line["checked"] = line["key"] in checks and line["amount"] <= checks[line["key"]] + 1e-6
        line["quantity"] = amount_text(line["amount"], line["unit"])
    return sorted(lines.values(), key=lambda x: (x["checked"], x["name"].casefold()))
