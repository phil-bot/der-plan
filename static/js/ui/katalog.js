"use strict";
// ---------- Produktkatalog: Vorschläge für Zutaten und Einkaufsartikel ----------
// Was gespeichert werden darf, entscheidet der Server (app/supermarkt.py). Hier gibt es die Vorschlagslisten
// und einen Sofort-Hinweis beim Tippen, mit derselben Namenssuche wie im Backend.
let CATALOG = null;
const CAT_SUFFIXES = ["en", "n", "e", "s", "er"];
const catNorm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
const catFold = (s) =>
  s.replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss");
// Bei Katalognamen zählt „s“ nicht als Endung („Eis“ und „Reis“ sind schon Einzahl), wie im Backend
const catStems = (s, catalog = false) =>
  CAT_SUFFIXES.filter(
    (x) => s.endsWith(x) && s.length - x.length >= 2 && !(catalog && x === "s"),
  ).map((x) => s.slice(0, -x.length));

function buildCatalogIndex(products) {
  const exact = new Map();
  const folded = new Map();
  const stem = new Map();
  const stemFolded = new Map();
  for (const p of products) {
    const n = catNorm(p.name);
    if (!exact.has(n)) exact.set(n, p);
    if (!folded.has(catFold(n))) folded.set(catFold(n), p);
    catStems(n, true).forEach((s) => stem.has(s) || stem.set(s, p));
    catStems(catFold(n), true).forEach((s) => stemFolded.has(s) || stemFolded.set(s, p));
  }
  return { exact, folded, stem, stemFolded };
}

// Lädt den Katalog einmal und legt die Vorschlagsliste der Produkte in die Seite
async function loadCatalog() {
  if (CATALOG) return CATALOG;
  const data = await api("GET", "/supermarkt");
  CATALOG = { ...data, index: buildCatalogIndex(data.products) };
  document.body.insertAdjacentHTML(
    "beforeend",
    `<datalist id="products">${data.products.map((p) => `<option value="${esc(p.name)}">`).join("")}</datalist>`,
  );
  return CATALOG;
}

// Produkt zu einem eingegebenen Namen oder null (gleiche Reihenfolge wie im Backend)
function catalogProduct(raw) {
  if (!CATALOG) return null;
  const { exact, folded, stem, stemFolded } = CATALOG.index;
  const n = catNorm(raw);
  if (!n) return null;
  const f = catFold(n);
  const direct = exact.get(n) || folded.get(f);
  if (direct) return direct;
  for (const s of catStems(n)) if (exact.has(s)) return exact.get(s);
  for (const s of catStems(f)) if (folded.has(s)) return folded.get(s);
  return stem.get(n) || stemFolded.get(f) || null;
}

// Hinweis am Feld: nur geänderte Namen außerhalb des Katalogs werden beanstandet (Altdaten bleiben speicherbar)
function checkCatalogInput(el) {
  const v = el.value.trim();
  el.setCustomValidity(
    !v || v === el.defaultValue.trim() || catalogProduct(v)
      ? ""
      : "Nicht im Katalog. Bitte einen Vorschlag aus der Liste wählen.",
  );
}
document.addEventListener("input", (ev) => {
  if (ev.target.matches && ev.target.matches("[data-catalog]")) checkCatalogInput(ev.target);
});
