"use strict";
// ---------- Einkauf (große Liste: allgemeine Artikel und Artikel aus dem Essensplan) ----------
const fmtNum = (n) => (n === null ? "" : String(n).replace(".", ","));
function ingredientRow(i) {
  return `<li class="${i.checked ? "done" : ""}">
    <input type="checkbox" data-ing-check="${esc(i.key)}" ${i.checked ? "checked" : ""} aria-label="${esc(i.name)} erledigt">
    <span class="main">${esc(i.name)}${i.quantity ? ` <span class="muted">· ${esc(i.quantity)}</span>` : ""}${i.note ? ` <span class="muted">· ${esc(i.note)}</span>` : ""}<br><span class="tag">aus Rezept: ${esc(i.from.join(", "))}</span>${i.open ? ' <span class="muted">Menge unvollständig, Anwesenheit fehlt</span>' : ""}</span></li>`;
}
function shopRow(i, withOrigin = true) {
  if (i.key !== undefined) return ingredientRow(i);
  if (editingShop === i.id) return shopEdit(i);
  const origin =
    withOrigin && i.meal_id
      ? `<span class="tag">aus Essen: ${esc(dayLabel(i.meal_day))} · ${esc(slotName(i.meal_slot))} · ${esc(i.meal_description)}</span>`
      : "";
  return `<li class="${i.checked ? "done" : ""}">
    <input type="checkbox" data-shop-check="${i.id}" ${i.checked ? "checked" : ""} aria-label="${esc(i.name)} erledigt">
    <span class="main">${esc(i.name)}${i.quantity ? ` <span class="muted">· ${esc(i.quantity)}</span>` : ""}${i.note ? ` <span class="muted">· ${esc(i.note)}</span>` : ""}${origin ? `<br>${origin}` : ""}</span>
    <span class="item-actions"><button type="button" class="btn ghost icon" data-shop-edit="${i.id}" aria-label="${esc(i.name)} bearbeiten" title="Bearbeiten">${icon("edit")}</button></span></li>`;
}
// Gleiche Produkte mit demselben Haken-Stand als eine Zeile (die Summe liefert der Server)
function shopLines(items) {
  const lines = new Map();
  for (const i of items) {
    const id = `${i.group}|${i.checked ? 1 : 0}`;
    if (!lines.has(id)) lines.set(id, { id, items: [] });
    lines.get(id).items.push(i);
  }
  return [...lines.values()];
}
function shopLine(line) {
  if (line.items.length === 1) return shopRow(line.items[0]);
  const first = line.items[0];
  // Beim Bearbeiten eines Einzelpostens bleibt die Zeile offen
  const open = openShopLines.has(line.id) || line.items.some((i) => i.key === undefined && i.id === editingShop);
  return `<li class="shop-multi ${first.checked ? "done" : ""}">
    <div class="shop-head">
    <input type="checkbox" data-group-check="${esc(line.id)}" ${first.checked ? "checked" : ""} aria-label="${esc(first.group_name)} erledigt">
    <button type="button" class="linkbtn shop-toggle" data-group-toggle="${esc(line.id)}" aria-expanded="${open}" data-allow-read><span class="main">${esc(first.group_name)}${first.total ? ` <span class="muted">· ${esc(first.total)}</span>` : ""}</span> <span class="tag">${line.items.length} Posten ${open ? "▴" : "▾"}</span></button>
    </div>
    ${open ? `<ul class="list shop-sub">${line.items.map((i) => shopRow(i)).join("")}</ul>` : ""}
  </li>`;
}
function shopEdit(i) {
  const buttons = `<button class="btn danger icon" type="button" data-shop-delete="${i.id}" data-name="${esc(i.name)}" aria-label="${esc(i.name)} löschen" title="Löschen">${icon("trash")}</button>
    ${ibtn("save", "Speichern", { type: "submit" })}`;
  return `<li class="editing"><form data-shop-form="${i.id}">${productRow(i, buttons, true)}</form></li>`;
}
function wireShop(view, reload) {
  view.querySelectorAll("[data-ing-check]").forEach(
    (c) =>
      (c.onchange = async () => {
        await quiet(
          act("PUT", "/shopping/ingredient", {
            key: c.dataset.ingCheck,
            checked: c.checked,
          }),
        );
        reload();
      }),
  );
  view.querySelectorAll("[data-shop-check]").forEach(
    (c) =>
      (c.onchange = async () => {
        await quiet(
          act("PATCH", "/shopping/" + c.dataset.shopCheck, {
            checked: c.checked,
          }),
        );
        reload();
      }),
  );
  view.querySelectorAll("[data-shop-edit]").forEach(
    (b) =>
      (b.onclick = () => {
        editingShop = Number(b.dataset.shopEdit);
        reload();
      }),
  );
  view.querySelectorAll("[data-shop-cancel]").forEach(
    (b) =>
      (b.onclick = () => {
        editingShop = null;
        reload();
      }),
  );
  view.querySelectorAll("[data-shop-form]").forEach(
    (f) =>
      (f.onsubmit = async (ev) => {
        ev.preventDefault();
        const r = await quiet(
          act("PATCH", "/shopping/" + f.dataset.shopForm, rowData(f)),
        );
        if (r) editingShop = null;
        reload();
      }),
  );
  view.querySelectorAll("[data-shop-delete]").forEach(
    (b) =>
      (b.onclick = async () => {
        if (!ask(`Artikel „${b.dataset.name}“ löschen?`)) return;
        await quiet(act("DELETE", "/shopping/" + b.dataset.shopDelete));
        editingShop = null;
        reload();
      }),
  );
}
// Nach Kategorien des Supermarkts gruppiert (der Server liefert die Liste schon in dieser Reihenfolge)
function shopGroups(items) {
  const groups = [];
  for (const i of items) {
    const last = groups[groups.length - 1];
    if (last && last.id === i.category.id) last.items.push(i);
    else groups.push({ id: i.category.id, name: i.category.name, items: [i] });
  }
  return groups;
}
// Die Zahl am Reiter nennt nur offene Artikel
const openShop = (items) => shopLines(items).filter((l) => !l.items[0].checked).length;
// Ein Unterreiter je Abteilung mit Artikeln, davor „Alle“. activeShop === null bedeutet „Alle“.
function shopTabs(groups, items) {
  const tab = (id, name, count) =>
    `<button type="button" role="tab" class="subtab" aria-selected="${activeShop === id}" data-shop-tab="${id === null ? "" : esc(String(id))}" data-allow-read>${esc(name)} <span class="muted">(${count})</span></button>`;
  return `<div class="subtabs shop-tabs" role="tablist" aria-label="Abteilungen">
    ${tab(null, "Alle", openShop(items))}${groups.map((g) => tab(g.id, g.name, openShop(g.items))).join("")}
  </div>`;
}
function shopList(groups) {
  const shown = activeShop === null ? groups : groups.filter((g) => g.id === activeShop);
  return (
    shown
      .map(
        (g) =>
          // bei nur einer Abteilung nennt schon der Reiter den Namen
          `<section class="shop-group">${activeShop === null ? `<h3>${esc(g.name)}</h3>` : ""}<ul class="list">${shopLines(g.items).map(shopLine).join("")}</ul></section>`,
      )
      .join("") || '<ul class="list"><li class="muted">Leer.</li></ul>'
  );
}
async function einkauf(view) {
  const [items] = await Promise.all([api("GET", "/shopping"), loadCatalog()]);
  const groups = shopGroups(items);
  // Ist die gewählte Abteilung leer geworden, wieder „Alle“ zeigen
  if (!groups.some((g) => g.id === activeShop)) activeShop = null;
  view.innerHTML = `
  <section class="card">
    <h2>Einkaufsliste</h2>
    <p class="muted">Artikel aus dem Essensplan stehen hier auch, mit dem Hinweis „aus Essen“. Abhaken gilt überall. Produkte gibt es nur aus dem Katalog, die Liste ist nach Supermarkt-Abteilungen geordnet. Menge und Einheit sind optional.</p>
    ${groups.length ? shopTabs(groups, items) : ""}
  </section>
  <section class="card" aria-label="Artikel">
    <h2>${esc(activeShop === null ? "Alle Artikel" : groups.find((g) => g.id === activeShop).name)}</h2>
    ${ROLE === "read" ? "" : `<form id="shopForm" class="add-box">${productRow({}, ibtn("add", "Hinzufügen", { type: "submit" }), true, false, "Was fehlt noch?")}</form>`}
    ${shopList(groups)}
  </section>`;
  const form = $("#shopForm");
  if (form)
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      await quiet(act("POST", "/shopping", rowData(ev.target)));
      einkauf(view);
    };
  view.querySelectorAll("[data-shop-tab]").forEach(
    (b) =>
      (b.onclick = () => {
        const id = b.dataset.shopTab;
        const group = groups.find((g) => String(g.id) === id);
        activeShop = group ? group.id : null;
        editingShop = null;
        einkauf(view);
      }),
  );
  view.querySelectorAll("[data-group-toggle]").forEach(
    (b) =>
      (b.onclick = () => {
        const id = b.dataset.groupToggle;
        if (!openShopLines.delete(id)) openShopLines.add(id);
        einkauf(view);
      }),
  );
  // Der Haken an der Sammelzeile gilt für alle Einzelposten
  view.querySelectorAll("[data-group-check]").forEach(
    (c) =>
      (c.onchange = async () => {
        const line = shopLines(items).find((l) => l.id === c.dataset.groupCheck);
        for (const i of line ? line.items : []) {
          const ok = await quiet(
            i.key === undefined
              ? act("PATCH", "/shopping/" + i.id, { checked: c.checked })
              : act("PUT", "/shopping/ingredient", { key: i.key, checked: c.checked }),
          );
          if (!ok) break;
        }
        einkauf(view);
      }),
  );
  wireShop(view, () => einkauf(view));
}
