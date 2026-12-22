"use strict";
// ---------- Produktkatalog: Vorschläge für Zutaten und Einkaufsartikel ----------
// Was gespeichert werden darf, entscheidet der Server (app/supermarkt.py). Hier gibt es die Vorschlagsliste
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
  // Synonyme nach allen Produktnamen: Ein echter Name gewinnt immer
  for (const p of products)
    for (const a of p.aliases || []) {
      if (!exact.has(a)) exact.set(a, p);
      if (!folded.has(catFold(a))) folded.set(catFold(a), p);
    }
  return { exact, folded, stem, stemFolded };
}

// Lädt den Katalog einmal und legt merkt ihn sich
async function loadCatalog() {
  if (CATALOG) return CATALOG;
  const data = await api("GET", "/supermarkt");
  CATALOG = { ...data, index: buildCatalogIndex(data.products) };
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

// ---------- Vorschlagsliste unter dem Produktfeld ----------
// Öffnet sich beim Antippen (gruppiert nach Abteilungen), filtert beim Tippen, bedienbar mit ↑ ↓ Enter Esc.
let ac = null; // { input, box, hits, active }
let acPicking = false;

function acClose() {
  if (!ac) return;
  ac.box.remove();
  ac.input.setAttribute("aria-expanded", "false");
  ac.input.removeAttribute("aria-activedescendant");
  ac = null;
}

// Treffer: ohne Suchtext alle nach Abteilung, sonst Anfang vor Wortmitte
function acHits(query) {
  const order = CATALOG.categories.map((c) => c.name);
  const byCategory = (a, b) =>
    order.indexOf(a.category) - order.indexOf(b.category) || a.name.localeCompare(b.name, "de");
  const q = catFold(catNorm(query));
  if (!q) return [...CATALOG.products].sort(byCategory);
  const match = catalogProduct(query);
  const rank = (p) => {
    const n = catFold(catNorm(p.name));
    if (p === match) return 0;
    if (n.startsWith(q)) return 1;
    if (n.includes(q)) return 2;
    return (p.aliases || []).some((a) => catFold(a).startsWith(q)) ? 3 : -1;
  };
  return CATALOG.products
    .map((p) => [rank(p), p])
    .filter(([r]) => r >= 0)
    .sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name, "de"))
    .map(([, p]) => p);
}

function acOpen(input, showAll = false) {
  if (!CATALOG) return;
  if (!ac || ac.input !== input) {
    acClose();
    const box = document.createElement("div");
    box.className = "ac";
    box.id = "acList";
    box.setAttribute("role", "listbox");
    box.setAttribute("aria-label", "Produktvorschläge");
    // Fokus bleibt im Feld, Wischen zum Scrollen bleibt möglich
    box.addEventListener("mousedown", (ev) => ev.preventDefault());
    box.addEventListener("click", (ev) => {
      ev.preventDefault();
      const opt = ev.target.closest("[data-i]");
      if (opt) acPick(Number(opt.dataset.i));
    });
    const row = input.closest("[data-pz]");
    row.appendChild(box);
    ac = { input, box, hits: [], active: -1 };
  }
  const query = showAll ? "" : input.value;
  ac.hits = acHits(query);
  ac.active = query.trim() && ac.hits.length ? 0 : -1;
  let group = null;
  ac.box.innerHTML = ac.hits.length
    ? ac.hits
        .map((p, i) => {
          const head = !query.trim() && p.category !== group
            ? `<div class="ac-group" role="presentation">${esc((group = p.category))}</div>`
            : "";
          const hint = query.trim() ? `<small>${esc(p.category)}</small>` : "";
          return `${head}<div class="ac-opt" role="option" id="ac-${i}" data-i="${i}" aria-selected="false"><span>${esc(p.name)}</span>${hint}</div>`;
        })
        .join("")
    : `<div class="ac-empty">Nicht im Katalog. Bitte anders schreiben oder ein anderes Produkt suchen.</div>`;
  // Unter dem Eingabefeld, über die Breite der ganzen Zeile
  ac.box.style.top = `${input.offsetTop + input.offsetHeight + 4}px`;
  input.setAttribute("aria-expanded", "true");
  input.setAttribute("aria-controls", "acList");
  acMark();
  ac.box.scrollIntoView({ block: "nearest" });
}

function acMark() {
  ac.box.querySelectorAll("[data-i]").forEach((el) => {
    const on = Number(el.dataset.i) === ac.active;
    el.setAttribute("aria-selected", String(on));
    if (on) {
      ac.input.setAttribute("aria-activedescendant", el.id);
      el.scrollIntoView({ block: "nearest" });
    }
  });
}

function acPick(i) {
  const { input } = ac;
  const product = ac.hits[i];
  if (!product) return;
  acClose();
  acPicking = true;
  input.value = product.name;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true })); // passt die Einheiten an
  acPicking = false;
}

const isCatalogInput = (el) => el.matches && el.matches("[data-catalog]");
document.addEventListener("click", (ev) => {
  if (isCatalogInput(ev.target)) acOpen(ev.target, true);
});
document.addEventListener("input", (ev) => {
  if (!acPicking && isCatalogInput(ev.target)) acOpen(ev.target);
});
document.addEventListener("focusout", (ev) => {
  if (ac && ev.target === ac.input) acClose();
});
document.addEventListener("keydown", (ev) => {
  if (!isCatalogInput(ev.target) || ev.isComposing) return;
  const open = ac && ac.input === ev.target;
  if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
    ev.preventDefault();
    if (!open) return acOpen(ev.target, true);
    const n = ac.hits.length;
    if (!n) return;
    const step = ev.key === "ArrowDown" ? 1 : -1;
    ac.active = ac.active < 0 ? (step > 0 ? 0 : n - 1) : (ac.active + step + n) % n;
    acMark();
  } else if (open && ev.key === "Enter" && ac.active >= 0) {
    ev.preventDefault();
    acPick(ac.active);
  } else if (open && ev.key === "Escape") {
    ev.preventDefault(); // schließt nur die Liste, nicht den Dialog
    ev.stopPropagation();
    acClose();
  }
});
