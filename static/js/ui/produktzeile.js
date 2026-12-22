"use strict";
// ---------- Gemeinsame Eingabezeile: Produkt, Menge, Einheit, Notiz ----------
// Rezept-Editor und Einkaufsliste benutzen dieselbe Zeile. Das Produkt kommt aus dem Katalog, die Einheit aus
// der Liste, die der Katalog für dieses Produkt vorsieht. Der Server prüft beides noch einmal.

// <option>-Liste der Einheiten. current: bisherige Einheit (null: Vorgabe des Produkts wählen).
// Eine gespeicherte Einheit bleibt auch wählbar, wenn der Katalog sie nicht (mehr) kennt.
function unitOptionsHtml(name, current = null, keepBlank = false) {
  const product = catalogProduct(name);
  const list = [...(product ? product.units : CATALOG.units)];
  let selected = current;
  if (selected === "") {
    if (list.includes("Stück")) selected = "Stück"; // ohne Einheit zählt als Stück
    else if (keepBlank) list.unshift(""); // gespeicherte Zeile ohne Einheit bleibt unverändert
  } else if (selected !== null && !list.includes(selected)) list.unshift(selected);
  if (!list.includes(selected)) selected = list[0];
  return list
    .map(
      (u) =>
        `<option value="${esc(u)}" ${u === selected ? "selected" : ""}>${esc(u || "–")}</option>`,
    )
    .join("");
}

// v: { name, amount, unit, note }. extra: weitere Elemente am Zeilenende (Buttons).
// compact: eine Zeile ohne Beschriftungen (Spaltenköpfe stehen einmal über der Liste), die Notiz klappt per
// Knopf auf. Sie bleibt offen, wenn schon eine Notiz da ist. Der Rezept-Editor nutzt das, weil dort viele
// Zeilen gleichzeitig offen sind.
function productRow(v = {}, extra = "", required = false, compact = false, label = "Produkt") {
  const keepBlank = v.amount != null && v.unit === "";
  if (compact) {
    const hasNote = Boolean(v.note);
    return `<div class="row pz pz-compact" data-pz>
    <input data-f="name" data-catalog role="combobox" aria-expanded="false" aria-autocomplete="list" autocomplete="off" maxlength="150" aria-label="Produkt" placeholder="Produkt suchen …" ${required ? "required" : ""} value="${esc(v.name || "")}">
    <input data-f="amount" inputmode="decimal" aria-label="Menge" placeholder="Menge" value="${fmtNum(v.amount ?? null)}">
    <select data-f="unit" aria-label="Einheit">${unitOptionsHtml(v.name || "", v.unit === undefined ? null : v.unit, keepBlank)}</select>
    <button type="button" class="btn ghost icon pz-notebtn ${hasNote ? "has-note" : ""}" data-note-toggle aria-expanded="${hasNote}" aria-label="Notiz" title="Notiz">${icon("note")}</button>
    ${extra}
    <input data-f="note" class="pz-note" maxlength="150" aria-label="Notiz" placeholder="Notiz, z. B. gesiebt" ${hasNote ? "" : "hidden"} value="${esc(v.note || "")}">
  </div>`;
  }
  return `<div class="row pz" data-pz>
    <label class="grow2">${esc(label)} <input data-f="name" data-catalog role="combobox" aria-expanded="false" aria-autocomplete="list" autocomplete="off" maxlength="150" placeholder="Produkt suchen …" ${required ? "required" : ""} value="${esc(v.name || "")}"></label>
    <label class="mini">Menge <input data-f="amount" inputmode="decimal" value="${fmtNum(v.amount ?? null)}"></label>
    <label class="mini">Einheit <select data-f="unit">${unitOptionsHtml(v.name || "", v.unit === undefined ? null : v.unit, keepBlank)}</select></label>
    <label>Notiz <input data-f="note" maxlength="150" value="${esc(v.note || "")}"></label>
    ${extra}
  </div>`;
}

// Felder einer Zeile (oder eines Formulars mit einer Zeile) als Objekt { name, amount, unit, note }
const rowData = (el) =>
  Object.fromEntries(
    [...el.querySelectorAll("[data-f]")].map((i) => [i.dataset.f, i.value.trim()]),
  );

// Wird ein Produkt gewählt, zeigt die Einheit nur noch dessen Liste. Eine Einheit, die der Nutzer selbst
// gewählt hat, bleibt stehen, solange das Produkt sie kennt, sonst gilt die Vorgabe des Produkts.
document.addEventListener("change", (ev) => {
  const el = ev.target;
  if (!el.matches) return;
  if (el.matches('[data-pz] select[data-f="unit"]')) el.dataset.touched = "1";
  if (!el.matches('[data-pz] [data-f="name"]')) return;
  const unit = el.closest("[data-pz]").querySelector('[data-f="unit"]');
  const product = catalogProduct(el.value);
  const known = (product ? product.units : CATALOG.units).includes(unit.value);
  unit.innerHTML = unitOptionsHtml(el.value, unit.dataset.touched && known ? unit.value : null);
});

// Kompakte Zeile: Notiz auf- und zuklappen. Der Knopf ist hervorgehoben, solange eine Notiz drinsteht.
document.addEventListener("click", (ev) => {
  const btn = ev.target.closest && ev.target.closest("[data-note-toggle]");
  if (!btn) return;
  const note = btn.closest("[data-pz]").querySelector('[data-f="note"]');
  note.hidden = !note.hidden;
  btn.setAttribute("aria-expanded", String(!note.hidden));
  if (!note.hidden) note.focus();
});
document.addEventListener("input", (ev) => {
  const el = ev.target;
  if (!el.matches || !el.matches('.pz-compact [data-f="note"]')) return;
  el.closest("[data-pz]").querySelector("[data-note-toggle]").classList.toggle("has-note", el.value.trim() !== "");
});
