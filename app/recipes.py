"""Rezepte: Mengen auf die Anwesenden hochrechnen und über alle Essen zusammenzählen."""
import math

BASE = {"kg": ("g", 1000), "l": ("ml", 1000)}


def day_persons(conn, eid):
    """{Tag: Summe der Faktoren der Anwesenden}. Tage ohne Eintrag fehlen."""
    return {r["day"]: r["n"] for r in conn.execute(
        "SELECT pr.day, SUM(pa.factor) AS n FROM presence pr JOIN participants pa ON pa.id = pr.participant_id "
        "WHERE pr.event_id = ? GROUP BY pr.day", (eid,))}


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


def shopping_ingredients(conn, eid):
    """Eine Zeile je Zutat und Einheit. Der Haken gilt nur, solange die Menge nicht gestiegen ist."""
    recipes = {r["id"]: r for r in recipes_list(conn, eid)}
    persons = day_persons(conn, eid)
    checks = {r["key"]: r["amount"] for r in conn.execute(
        "SELECT key, amount FROM shopping_checks WHERE event_id = ?", (eid,))}
    lines = {}
    for m in conn.execute("SELECT day, recipe_id FROM meals WHERE event_id = ? AND recipe_id IS NOT NULL "
                          "ORDER BY day, id", (eid,)).fetchall():
        recipe = recipes[m["recipe_id"]]
        for i in scaled(recipe, persons.get(m["day"])):
            unit, mult = BASE.get(i["unit"], (i["unit"], 1))
            key = f"{i['name'].casefold()}|{unit}"
            line = lines.setdefault(key, {"key": key, "name": i["name"], "unit": unit, "amount": 0.0,
                                          "open": False, "from": []})
            if i["amount"] is not None:
                line["amount"] += i["amount"] * mult
            elif m["day"] not in persons:
                line["open"] = True
            if recipe["name"] not in line["from"]:
                line["from"].append(recipe["name"])
    for line in lines.values():
        line["checked"] = line["key"] in checks and line["amount"] <= checks[line["key"]] + 1e-6
        line["quantity"] = amount_text(line["amount"], line["unit"])
    return sorted(lines.values(), key=lambda x: (x["checked"], x["name"].casefold()))
