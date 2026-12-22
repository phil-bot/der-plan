"""Produktkatalog (supermarkt.json): erlaubte Zutaten und Artikel, Kategorien, Einheitenumrechnung.

Die Datei wird bei jeder Änderung (Änderungsdatum) automatisch neu gelesen. Wer den Katalog erweitert,
braucht den Server dafür nicht neu zu starten. Ist die Datei gerade kaputt, bleibt der letzte gültige Stand aktiv.
"""
import json
import math
import os
import sys
import threading

PATH = os.path.join(os.path.dirname(__file__), "supermarkt.json")

BASE_UNITS = ("g", "ml", "stk")  # Einheiten, in denen der Katalog rechnet
# Anzeige der Einheiten. Alles, was hier nicht steht, wird mit großem Anfangsbuchstaben angezeigt.
LABELS = {"stk": "Stück", "packung": "Pck.", "el": "EL", "tl": "TL"}
# Schreibweisen, die zusätzlich akzeptiert werden
ALIASES = {
    "stück": "stk", "stk.": "stk", "st": "stk", "st.": "stk",
    "pck.": "packung", "pck": "packung", "pckg.": "packung", "pk.": "packung",
    "gramm": "g", "kilogramm": "kg", "liter": "l", "milliliter": "ml",
    "esslöffel": "el", "teelöffel": "tl",
}
SUFFIXES = ("en", "n", "e", "s", "er")  # Plural-Endungen, eine Endung Unterschied genügt
UNKNOWN_CATEGORY = {"id": "unbekannt", "name": "Nicht im Katalog", "sort": 1000}
# Ohne eigene Liste "units" im Katalog sind diese Einheiten nicht automatisch erlaubt (sie passen je Produkt unterschiedlich)
AUTO_SKIP = {"dose", "glas", "becher", "packung", "päckchen", "bund", "scheibe", "prise", "messerspitze"}

_lock = threading.Lock()
_cache = {"mtime": None, "data": None}


def norm(text):
    return " ".join(str(text or "").lower().split())


def fold(text):
    """Umlaute vereinfachen, damit „Äpfel“ und „Apfel“ zusammenfinden."""
    return text.replace("ä", "a").replace("ö", "o").replace("ü", "u").replace("ß", "ss")


def stems(text, catalog=False):
    """Formen ohne Plural-Endung (mindestens zwei Buchstaben bleiben stehen).

    Bei Katalognamen (catalog=True) zählt „s“ nicht als Endung: „Eis“ und „Reis“ sind schon Einzahl,
    sonst würde „Ei“ auf „Eis“ statt auf „Eier“ fallen."""
    return {text[:-len(s)] for s in SUFFIXES if text.endswith(s) and len(text) - len(s) >= 2
            and not (catalog and s == "s")}


def _unit_keys(units, conversions):
    """Erlaubte Einheiten eines Produkts aus dem Katalog (Schlüssel, Reihenfolge bleibt). None: keine Liste angegeben."""
    if not isinstance(units, list):
        return None
    keys = []
    for u in units:
        k = ALIASES.get(norm(u), norm(u))
        if (k in BASE_UNITS or k in conversions) and k not in keys:
            keys.append(k)
    return keys or None


def _sizes(overrides, conversions):
    """Packungsgrößen eines Produkts aus „unitOverrides“: Einheit -> Menge in der Katalog-Einheit des Produkts."""
    out = {}
    if isinstance(overrides, dict):
        for unit, value in overrides.items():
            key = ALIASES.get(norm(unit), norm(unit))
            if key in conversions and isinstance(value, (int, float)) and value > 0:
                out[key] = float(value)
    return out


def _build(raw):
    categories = {}
    for cid, c in raw.get("categories", {}).items():
        categories[cid] = {"id": cid, "name": c.get("name", cid), "sort": c.get("sortOrder", 999)}
    categories.setdefault("sonstiges", {"id": "sonstiges", "name": "Sonstiges", "sort": 99})
    conversions = {}
    for key, c in raw.get("unitConversions", {}).items():
        if c.get("to") in BASE_UNITS and c.get("factor"):
            conversions[key.lower()] = (c["to"], float(c["factor"]))
    products, exact, folded, stem, stem_folded = [], {}, {}, {}, {}
    for key, p in raw.get("products", {}).items():
        unit = p.get("unit")
        if unit not in BASE_UNITS or not p.get("name"):
            continue
        item = {"key": key, "name": p["name"], "unit": unit,
                "category": p.get("categoryId") if p.get("categoryId") in categories else "sonstiges",
                "density": p.get("density") or None, "piece": p.get("pieceWeight") or None,
                "units": _unit_keys(p.get("units"), conversions),
                "sizes": _sizes(p.get("unitOverrides"), conversions), "aliases": []}
        products.append(item)
        for name in (norm(key), norm(p["name"])):
            exact.setdefault(name, item)
            folded.setdefault(fold(name), item)
            for s in stems(name, catalog=True):
                stem.setdefault(s, item)
            for s in stems(fold(name), catalog=True):
                stem_folded.setdefault(s, item)
    # Synonyme nach allen Produktnamen eintragen: Ein echter Name gewinnt immer
    by_key = {p["key"]: p for p in products}
    for alias, target in raw.get("synonyms", {}).items():
        item = by_key.get(target) or exact.get(norm(target))
        name = norm(alias)
        if item and name not in exact:
            exact[name] = item
            folded.setdefault(fold(name), item)
            item["aliases"].append(name)
    return {"categories": categories, "conversions": conversions, "products": products,
            "exact": exact, "folded": folded, "stem": stem, "stem_folded": stem_folded}


def load():
    """Der aktuelle Katalog (wird bei Änderung der Datei neu gelesen)."""
    mtime = os.stat(PATH).st_mtime_ns
    with _lock:
        if _cache["mtime"] != mtime:
            try:
                with open(PATH, encoding="utf-8") as f:
                    _cache["data"] = _build(json.load(f))
            except (OSError, ValueError, AttributeError) as e:
                if _cache["data"] is None:
                    raise
                print(f"supermarkt.json nicht lesbar, letzter Stand bleibt aktiv: {e}", file=sys.stderr)
            _cache["mtime"] = mtime
        return _cache["data"]


def find(name):
    """Produkt zu einem eingegebenen Namen oder None.

    Reihenfolge: gleicher Name, Eingabe ohne Plural-Endung (Zwiebeln), Katalogname ohne Endung (Ei zu Eier),
    jeweils zuerst genau, dann mit vereinfachten Umlauten."""
    data = load()
    n = norm(name)
    if not n:
        return None
    f = fold(n)
    for index, q in ((data["exact"], n), (data["folded"], f)):
        if q in index:
            return index[q]
    for index, q in ((data["exact"], n), (data["folded"], f)):
        for s in sorted(stems(q)):
            if s in index:
                return index[s]
    for index, q in ((data["stem"], n), (data["stem_folded"], f)):
        if q in index:
            return index[q]
    return None


def category(product):
    """Kategorie eines Produkts (None: nicht im Katalog)."""
    if product is None:
        return dict(UNKNOWN_CATEGORY)
    return dict(load()["categories"][product["category"]])


def unit_key(unit):
    """Interner Schlüssel einer Einheit (g, kg, stk, el, ...), None bei unbekannten Einheiten. Leer ist Stück."""
    u = norm(unit)
    if not u:
        return "stk"
    u = ALIASES.get(u, u)
    return u if u in BASE_UNITS or u in load()["conversions"] else None


def label(key):
    return LABELS.get(key, key if key in ("g", "kg", "ml", "l") else key.capitalize())


def unit_label(unit):
    """Einheit in der einheitlichen Schreibweise (z. B. „stück“ zu „Stück“). Leer bleibt leer, unbekannt ist None."""
    if not norm(unit):
        return ""
    key = unit_key(unit)
    return label(key) if key else None


def to_base(amount, key):
    """(Menge, g|ml|stk) für eine bekannte Einheit."""
    if key in BASE_UNITS:
        return amount, key
    target, factor = load()["conversions"][key]
    return amount * factor, target


def convert(amount, unit, product):
    """Menge in der Katalog-Einheit des Produkts, als (Menge, Einheit) oder None, wenn es nicht rechenbar ist.

    Volumen zu Gewicht läuft über die Dichte (g je ml, ohne Angabe 1), Stück zu Gewicht über das Stückgewicht."""
    key = unit_key(unit)
    if key is None:
        return None
    target = product["unit"]
    if key in product["sizes"]:  # die Packungsgröße des Produkts geht vor dem Pauschalwert
        return amount * product["sizes"][key], label(target)
    amount, base = to_base(amount, key)
    if base == target:
        return amount, label(target)
    density, piece = product["density"] or 1.0, product["piece"]
    if base == "stk" and not piece:
        return None
    grams = {"g": amount, "ml": amount * density, "stk": amount * (piece or 0)}[base]
    if target == "g":
        return grams, "g"
    if target == "ml":
        return grams / density, "ml"
    return (grams / piece, label("stk")) if piece else None


TOLERANCE = 0.1
CONTAINERS = {"dose": ("Dose", "Dosen"), "glas": ("Glas", "Gläser")}


def containers(amount, product, used=None):
    """„≈ 2 Dosen“ zu einer Menge in der Katalog-Einheit, sonst leer. Nur für Produkte mit eigener Dosen- oder
    Glasgröße. used: in den Rezepten verwendete Einheit, sie geht vor der Reihenfolge im Katalog."""
    if not product or amount <= 0:
        return ""
    keys = [used] + (product["units"] or list(product["sizes"]))
    key = next((k for k in keys if k in CONTAINERS and k in product["sizes"]), None)
    if not key:
        return ""
    size = product["sizes"][key]
    n = max(1, int(amount // size))
    if amount - n * size > amount * TOLERANCE + 1e-6:  # aufrunden nur, wenn sonst mehr als 10 % fehlen
        n += 1
    return f"≈ {n} {CONTAINERS[key][n > 1]}"


def plain(amount, unit):
    """Menge und Einheit für Zutaten ohne Katalog-Treffer: nur auf g, ml, Stück vereinheitlichen, wo es eindeutig ist."""
    key = unit_key(unit)
    if key is None or (not norm(unit)):
        return amount, str(unit or "").strip()
    amount, base = to_base(amount, key)
    return amount, label(base)


def allowed_units(product):
    """Einheiten, in denen ein Produkt erfasst werden darf (Anzeige-Schreibweise, die erste ist die Vorgabe).

    Steht im Katalog eine Liste „units“, gilt sie. Sonst: die Einheit des Produkts samt Vielfachen und alle
    Einheiten, die sich damit sinnvoll umrechnen lassen (Volumen nur mit Dichte, Stück und Zehe nur mit Stückgewicht)."""
    if product["units"]:
        return [label(k) for k in product["units"]]
    base, piece = product["unit"], product["piece"]
    keys = [base] + {"g": ["kg"], "ml": ["l"], "stk": []}[base]
    if piece and base != "stk":
        keys.append("stk")
    if piece and base == "stk":
        keys += ["g", "kg"]
    if base == "ml" or product["density"]:  # Volumen nur, wenn sich daraus ein Gewicht rechnen lässt
        keys += ["ml", "l"] + [k for k, (to, _) in load()["conversions"].items() if to == "ml" and k not in AUTO_SKIP]
    return [label(k) for k in dict.fromkeys(keys)]


def suggestions():
    """Für das Frontend: Produktnamen mit Einheit und Kategorie, Kategorien und wählbare Einheiten."""
    data = load()
    units = ["g", "kg", "ml", "l", label("stk")] + [label(k) for k in data["conversions"] if k not in ("kg", "l")]
    return {
        "products": [{"name": p["name"], "unit": label(p["unit"]), "category": data["categories"][p["category"]]["name"],
                      "units": allowed_units(p), "aliases": p["aliases"]} for p in data["products"]],
        "categories": sorted(data["categories"].values(), key=lambda c: c["sort"]),
        "units": list(dict.fromkeys(units)),
    }
