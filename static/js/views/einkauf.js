"use strict";
// ---------- Einkauf (große Liste: allgemeine Artikel und Artikel aus dem Essensplan) ----------
const fmtNum = (n) => (n === null ? "" : String(n).replace(".", ","));
function ingredientRow(i) {
  return `<li class="${i.checked ? "done" : ""}">
    <input type="checkbox" data-ing-check="${esc(i.key)}" ${i.checked ? "checked" : ""} aria-label="${esc(i.name)} erledigt">
    <span class="main">${esc(i.name)}${i.quantity ? ` <span class="muted">· ${esc(i.quantity)}</span>` : ""}<br><span class="tag">aus Rezept: ${esc(i.from.join(", "))}</span>${i.open ? ' <span class="muted">Menge unvollständig, Anwesenheit fehlt</span>' : ""}</span></li>`;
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
    <span class="main">${esc(i.name)}${i.note ? ` <span class="muted">· ${esc(i.note)}</span>` : ""}${origin ? `<br>${origin}` : ""}</span>
    <span class="item-actions"><button type="button" class="btn ghost icon" data-shop-edit="${i.id}" aria-label="${esc(i.name)} bearbeiten" title="Bearbeiten">${icon("edit")}</button></span></li>`;
}
function shopEdit(i) {
  return `<li class="editing"><form class="row" data-shop-form="${i.id}">
    <label class="grow2">Artikel <input name="name" maxlength="150" required value="${esc(i.name)}"></label>
    <label class="narrow">Notiz / Menge <input name="note" maxlength="150" value="${esc(i.note || "")}"></label>
    <button class="btn danger icon" type="button" data-shop-delete="${i.id}" data-name="${esc(i.name)}" aria-label="${esc(i.name)} löschen" title="Löschen">${icon("trash")}</button>
    ${ibtn("save", "Speichern", { type: "submit" })}
  </form></li>`;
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
          act("PATCH", "/shopping/" + f.dataset.shopForm, formData(f)),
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
async function einkauf(view) {
  const items = await api("GET", "/shopping");
  view.innerHTML = `
  <section class="card">
    <h2>Einkaufsliste</h2>
    <p class="muted">Artikel aus dem Essensplan stehen hier auch, mit dem Hinweis „aus Essen“. Abhaken gilt überall.</p>
    <form class="row nowrap" id="shopForm">
      <label>Artikel <input name="name" maxlength="150" required></label>
      <label>Notiz / Menge <input name="note" maxlength="150"></label>
      ${ibtn("add", "Hinzufügen", { type: "submit" })}
    </form>
    <ul class="list" style="margin-top:12px">${items.map((i) => shopRow(i)).join("") || '<li class="muted">Leer.</li>'}</ul>
  </section>`;
  $("#shopForm").onsubmit = async (ev) => {
    ev.preventDefault();
    await quiet(act("POST", "/shopping", formData(ev.target)));
    einkauf(view);
  };
  wireShop(view, () => einkauf(view));
}
