"use strict";
// ---------- Listen (ein Unterreiter je Liste, Packliste und Wünsche) ----------
const NO_PERSON = "– niemand (Wunsch)";
function listTabs(lists, items, people) {
  const active = lists.find((l) => l.id === activeList);
  return `<section class="card list-bar">
  <div class="card-head">
  <h2>Listen</h2>
  <div class="head-actions">${active ? `<button type="button" class="btn ghost icon" data-list-edit="${active.id}" aria-label="${esc(active.name)} umbenennen" title="Liste umbenennen">${icon("edit")}</button>` : ""}<button type="button" class="btn icon" id="listPlus" aria-expanded="${listFormOpen}" aria-label="Neue Liste anlegen" title="Neue Liste">${icon("add")}</button></div>
  </div>
  <div class="list-bar-row">
  <div class="subtabs" role="tablist" aria-label="Listen">
  ${lists.map((l) => `<button type="button" role="tab" class="subtab" aria-selected="${l.id === activeList}" data-list-tab="${l.id}" data-allow-read>${esc(l.name)} <span class="muted">(${items.filter((i) => i.list_id === l.id).length})</span></button>`).join("")}
  </div>
  </div>
  ${active && editingList === active.id ? listEditForm(active) : ""}
  ${
    listFormOpen
      ? `<form class="row add-row" id="listForm">
    <label class="grow2">Name der Liste <input name="name" maxlength="80" required placeholder="z. B. Spiele"></label>
    <button type="button" class="btn ghost" id="listFormCancel">Abbrechen</button>
    ${ibtn("add", "Anlegen", { type: "submit" })}
    </form>`
      : ""
  }
  </section>`;
}
function addForm(listId, people) {
  return `<form class="row add-row" data-add-form="${listId}">
  <label class="grow2">Text <input name="text" maxlength="200" required></label>
  <label class="narrow">Wer bringt es mit? <select name="who">${whoOptions(people, packPerson, NO_PERSON)}</select></label>
  ${ibtn("add", "Hinzufügen", { type: "submit" })}
  </form>`;
}
function itemRow(i, people) {
  if (editingWish === i.id) return wishEdit(i, people);
  const bring = isBring(i);
  const check = bring
    ? `<input type="checkbox" data-wish-done="${i.id}" ${i.done ? "checked" : ""} aria-label="${esc(i.text)} erledigt">`
    : "";
  const who = bring
    ? `<br><span class="muted">Bringt: ${esc(i.group_name || i.participant_group || i.participant_name)}</span>`
    : "";
  return `<li class="${i.done ? "done" : ""}">
  ${check}
  <span class="main">${esc(i.text)}${who}</span>
  <span class="item-actions"><button type="button" class="btn ghost icon" data-wish-edit="${i.id}" aria-label="${esc(i.text)} bearbeiten" title="Bearbeiten">${icon("edit")}</button></span>
  </li>`;
}
function wishEdit(i, people) {
  return `<li class="editing"><form class="row" data-wish-form="${i.id}">
  <label class="grow2">Text <input name="text" maxlength="200" required value="${esc(i.text)}"></label>
  <label class="narrow">Wer bringt es mit? <select name="who">${whoOptions(people, wishKey(i), NO_PERSON)}</select></label>
  <button class="btn danger icon" type="button" data-wish-delete="${i.id}" data-name="${esc(i.text)}" aria-label="${esc(i.text)} löschen" title="Löschen">${icon("trash")}</button>
  ${ibtn("save", "Speichern", { type: "submit" })}
  </form></li>`;
}
function listEditForm(l) {
  return `<form class="row" data-list-form="${l.id}">
  <label class="grow2">Name <input name="name" maxlength="80" required value="${esc(l.name)}"></label>
  <button class="btn danger icon" type="button" data-list-delete="${l.id}" data-name="${esc(l.name)}" aria-label="Liste ${esc(l.name)} löschen" title="Liste löschen">${icon("trash")}</button>
  ${ibtn("save", "Speichern", { type: "submit" })}
  </form>`;
}
function listBlock(l, items, people) {
  const its = items.filter((i) => i.list_id === l.id);
  const bring = its.filter((i) => isBring(i)).sort((a, b) => a.done - b.done);
  const wishes = its.filter((i) => !isBring(i));
  const mine = packPerson ? its.filter((i) => wishKey(i) === packPerson) : [];
  const label = packPerson ? whoLabel(packPerson, people) : "";
  const hint = !packPerson
    ? ``
    : `<p class="muted">Filter ${esc(label)}: ${mine.filter((i) => i.done).length} von ${mine.length} erledigt.</p>`;
  const head = `<h2>${esc(l.name)}</h2>
  <div class="head-actions">
  <span class="muted">Filter: </span><select id="packPerson" title="Filter: Wer bringt es mit?" data-allow-read>${whoOptions(people, packPerson, "Alle")}</select>
  </div>`;
  const addBox =
    ROLE === "read"
      ? ""
      : `<section class="card" aria-label="Eintrag hinzufügen">
    <h2>Eintrag hinzufügen</h2>
    ${addForm(l.id, people)}
  </section>`;
  return `${addBox}
  ${
    wishes.length
      ? `<section class="card" aria-label="Wünsche ${esc(l.name)}">
    <h2>Wünsche</h2>
    <ul class="list">${wishes.map((i) => itemRow(i, people)).join("")}</ul>
    </section>`
      : ""
  }
  <section class="card" aria-label="Liste ${esc(l.name)}">
  <div class="card-head">${head}</div>
  ${
    bring.length
      ? `${hint}<ul class="list">${bring.map((i) => itemRow(i, people)).join("")}</ul>`
      : `<p class="muted">${packPerson ? `Keine Einträge von ${esc(whoLabel(packPerson, people))}.` : "Noch keine Einträge."}</p>`
  }
  </section>`;
}
async function wuensche(view) {
  const [lists, items, people] = await Promise.all([
    api("GET", "/wish-lists"),
    api("GET", "/wishes"),
    api("GET", "/participants"),
  ]);
  const validKeys = new Set(people.map(personKey));
  if (packPerson && !validKeys.has(packPerson) && !packPerson.startsWith("g:"))
    packPerson = null;
  if (!lists.some((l) => l.id === activeList))
    activeList = lists.length ? lists[0].id : null;
  const active = lists.find((l) => l.id === activeList);
  const shown = packPerson
    ? items.filter((i) => !isBring(i) || wishKey(i) === packPerson)
    : items;
  view.innerHTML = `
  ${listTabs(lists, items, people)}
  ${
    active
      ? listBlock(active, shown, people)
      : '<section class="card"><p class="muted">Noch keine Liste. Lege oben mit dem Plus die erste Liste an, zum Beispiel „Mitbringsel“ oder „Spiele“.</p></section>'
  }`;

  view.querySelectorAll("[data-list-tab]").forEach(
    (b) =>
      (b.onclick = () => {
        activeList = Number(b.dataset.listTab);
        editingList = null;
        editingWish = null;
        wuensche(view);
      }),
  );
  const cancelNew = $("#listFormCancel");
  if (cancelNew)
    cancelNew.onclick = () => {
      listFormOpen = false;
      wuensche(view);
    };
  $("#listPlus").onclick = () => {
    editingList = null;
    listFormOpen = !listFormOpen;
    wuensche(view);
  };
  const lf = $("#listForm");
  if (lf)
    lf.onsubmit = async (ev) => {
      ev.preventDefault();
      const data = formData(ev.target);
      const created = await quiet(act("POST", "/wish-lists", data));
      if (created) {
        listFormOpen = false;
        const nu = Array.isArray(created)
          ? created.find((l) => l.name === data.name.trim())
          : null;
        if (nu) activeList = nu.id;
        wuensche(view);
      }
    };
  const pp = $("#packPerson");
  if (pp)
    pp.onchange = (ev) => {
      packPerson = ev.target.value || null;
      wuensche(view);
    };
  view.querySelectorAll("[data-add-form]").forEach(
    (f) =>
      (f.onsubmit = async (ev) => {
        ev.preventDefault();
        const { who, ...rest } = formData(f);
        const r = await quiet(
          act("POST", "/wishes", {
            ...rest,
            ...whoFields(who, "participant_id", "group_name"),
            list_id: Number(f.dataset.addForm),
          }),
        );
        if (r) wuensche(view);
      }),
  );
  view.querySelectorAll("[data-wish-done]").forEach(
    (c) =>
      (c.onchange = async () => {
        await quiet(
          act("PATCH", "/wishes/" + c.dataset.wishDone, { done: c.checked }),
        );
        wuensche(view);
      }),
  );
  view.querySelectorAll("[data-wish-edit]").forEach(
    (b) =>
      (b.onclick = () => {
        editingWish = Number(b.dataset.wishEdit);
        editingList = null;
        wuensche(view);
      }),
  );
  view.querySelectorAll("[data-wish-cancel]").forEach(
    (b) =>
      (b.onclick = () => {
        editingWish = null;
        wuensche(view);
      }),
  );
  view.querySelectorAll("[data-wish-form]").forEach(
    (f) =>
      (f.onsubmit = async (ev) => {
        ev.preventDefault();
        const { who, ...rest } = formData(f);
        const r = await quiet(
          act("PATCH", "/wishes/" + f.dataset.wishForm, {
            ...rest,
            ...whoFields(who, "participant_id", "group_name"),
          }),
        );
        if (r) {
          editingWish = null;
          wuensche(view);
        }
      }),
  );
  view.querySelectorAll("[data-wish-delete]").forEach(
    (b) =>
      (b.onclick = async () => {
        if (!ask(`Eintrag „${b.dataset.name}“ löschen?`)) return;
        await quiet(act("DELETE", "/wishes/" + b.dataset.wishDelete));
        editingWish = null;
        wuensche(view);
      }),
  );
  view.querySelectorAll("[data-list-edit]").forEach(
    (b) =>
      (b.onclick = () => {
        editingList = Number(b.dataset.listEdit);
        editingWish = null;
        wuensche(view);
      }),
  );
  view.querySelectorAll("[data-list-cancel]").forEach(
    (b) =>
      (b.onclick = () => {
        editingList = null;
        wuensche(view);
      }),
  );
  view.querySelectorAll("[data-list-form]").forEach(
    (f) =>
      (f.onsubmit = async (ev) => {
        ev.preventDefault();
        const r = await quiet(
          act("PATCH", "/wish-lists/" + f.dataset.listForm, formData(f)),
        );
        if (r) {
          editingList = null;
          wuensche(view);
        }
      }),
  );
  view.querySelectorAll("[data-list-delete]").forEach(
    (b) =>
      (b.onclick = async () => {
        if (!ask(`Liste „${b.dataset.name}“ mit allen Einträgen löschen?`))
          return;
        await quiet(act("DELETE", "/wish-lists/" + b.dataset.listDelete));
        editingList = null;
        activeList = null;
        wuensche(view);
      }),
  );
}
