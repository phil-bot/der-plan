"""Rezepte: Mengen auf die Anwesenden hochrechnen und über alle Essen zusammenzählen (mit dem Produktkatalog)."""
import math

from app import supermarkt
from app.db import get_meal_times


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
            "SELECT amount, unit, name, note FROM recipe_items WHERE recipe_id = ? ORDER BY id", (r["id"],))]
    return out


def scaled(recipe, persons):
    """Zutaten für persons. Ohne Anwesenheit (None) bleibt die Menge offen."""
    out = []
    for i in recipe["items"]:
        amount = None
        if i["amount"] is not None and persons is not None:
            amount = i["amount"] * persons / recipe["persons"]
        out.append({"name": i["name"], "unit": i["unit"], "amount": amount, "note": i["note"]})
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


def group_items(items):
    """Markiert gleiche Produkte für die gemeinsame Anzeige. Jeder Eintrag bekommt „group“ (Name des Produkts)
    und „total“ (Summe aller Einträge dieser Gruppe mit demselben Haken-Stand). Gespeichert wird nichts."""
    sums = {}
    for it in items:
        product = supermarkt.find(it["name"])
        it["group"] = (product["name"] if product else it["name"]).casefold()
        it["group_name"] = product["name"] if product else it["name"]
        s = sums.setdefault((it["group"], bool(it["checked"])),
                            {"product": product, "units": {}, "missing": False, "used": None})
        amount, unit, used = it["amount"], it["unit"], it.pop("used", None)
        if not amount:
            s["missing"] = True
            continue
        if "key" not in it:  # eigene Artikel umrechnen, Rezept-Zutaten sind es schon
            key = supermarkt.unit_key(unit)
            used = key if key in supermarkt.CONTAINERS else None
            converted = supermarkt.convert(amount, unit, product) if product else None
            amount, unit = converted or supermarkt.plain(amount, unit)
        s["used"] = s["used"] or used
        s["units"][unit] = s["units"].get(unit, 0) + amount
    for it in items:
        s = sums[(it["group"], bool(it["checked"]))]
        parts = []
        for unit, amount in s["units"].items():
            part = amount_text(amount, unit) or f"{amount:g}".replace(".", ",")
            if s["product"] and unit == supermarkt.label(s["product"]["unit"]):
                hint = supermarkt.containers(amount, s["product"], s["used"])
                part += f" ({hint})" if hint else ""
            parts.append(part)
        if s["missing"] and parts:
            parts.append("ohne Menge")
        it["total"] = " + ".join(parts)
    return items


def shopping_ingredients(conn, eid):
    """Eine Zeile je Zutat und Einheit, nach Kategorien des Katalogs sortiert.

    Zutaten aus dem Katalog werden in dessen Einheit (g, ml, Stück) umgerechnet und zusammengezählt, die
    übrigen nur auf g, ml oder Stück vereinheitlicht. Der Haken gilt nur, solange die Menge nicht gestiegen ist."""
    recipes = {r["id"]: r for r in recipes_list(conn, eid)}
    persons = meal_persons(conn, eid)
    checks = {r["key"]: r["amount"] for r in conn.execute(
        "SELECT key, amount FROM shopping_checks WHERE event_id = ?", (eid,))}
    lines = {}
    for m in conn.execute("SELECT day, slot, recipe_id FROM meals WHERE event_id = ? AND recipe_id IS NOT NULL "
                          "ORDER BY day, id", (eid,)).fetchall():
        recipe = recipes[m["recipe_id"]]
        n = persons.get(m["day"], {}).get(m["slot"])
        if n == 0:  # zu dieser Mahlzeit ist niemand da (Ankunft später oder Abreise früher)
            continue
        for i in scaled(recipe, n):
            product = supermarkt.find(i["name"])
            name, amount, unit = i["name"], i["amount"], i["unit"]
            if product:
                name = product["name"]
                if amount is None:  # ohne Menge in die Zeile des Produkts, damit sie sich zusammenfindet
                    unit = supermarkt.label(product["unit"])
                else:
                    converted = supermarkt.convert(amount, unit, product)
                    if converted:
                        amount, unit = converted
                    else:  # nicht rechenbar (z. B. Stück ohne Stückgewicht): Einheit bleibt, wie sie ist
                        unit = supermarkt.unit_label(unit) or unit
            elif amount is not None:
                amount, unit = supermarkt.plain(amount, unit)
            key = f"{name.casefold()}|{unit}"
            line = lines.setdefault(key, {"key": key, "name": name, "unit": unit, "amount": 0.0, "open": False,
                                          "from": [], "notes": [], "category": supermarkt.category(product)})
            if product:
                line["product"] = product
                used = supermarkt.unit_key(i["unit"])
                if used in supermarkt.CONTAINERS and i["amount"] is not None:
                    line.setdefault("container", used)
            if i["note"] and i["note"] not in line["notes"]:
                line["notes"].append(i["note"])
            if amount is not None:
                line["amount"] += amount
            elif n is None:
                line["open"] = True
            if recipe["name"] not in line["from"]:
                line["from"].append(recipe["name"])
    for line in lines.values():
        line["checked"] = line["key"] in checks and line["amount"] <= checks[line["key"]] + 1e-6
        line["quantity"] = amount_text(line["amount"], line["unit"])
        product, used = line.pop("product", None), line.pop("container", None)
        if product and line["quantity"] and line["unit"] == supermarkt.label(product["unit"]):
            line["used"] = used
            hint = supermarkt.containers(line["amount"], product, used)
            if hint:
                line["quantity"] += f" ({hint})"
        line["note"] = ", ".join(line.pop("notes"))
    return sorted(lines.values(), key=lambda x: (x["category"]["sort"], x["checked"], x["name"].casefold()))
