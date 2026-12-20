"use strict";
// ---------- Essen (Kalender, Einkaufsliste je Gericht) ----------
function mealCell(m) {
  return `<div class="item">
    <button type="button" class="linkbtn" data-meal="${m.id}" data-allow-read>${esc(m.description)}</button>
    ${m.cook_name ? `<div class="muted">Koch: ${esc(m.cook_name)}</div>` : ""}
    ${m.details ? `<div class="muted">${linkify(m.details)}</div>` : ""}
  </div>`;
}
const linkify = (t) =>
  esc(t).replace(/https?:\/\/[^\s<]+/g, (u) => {
    const host = u.replace(/^https?:\/\/(www\.)?/, "").split(/[\/?#]/)[0];
    return `<a class="note-link" href="${u}" title="${u}" target="_blank" rel="noopener">↗ ${host}</a>`;
  });
// Kleines Markdown: erst alles maskieren, dann nur bekannte Muster umsetzen
function markdown(text) {
  const inline = (t) =>
    esc(t)
      .replace(
        /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<]+)/g,
        (m, label, url, bare) =>
          `<a href="${url || bare}" target="_blank" rel="noopener">${label || bare}</a>`,
      )
      .replace(
        /(<a [^>]*>.*?<\/a>)|\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|`([^`]+)`/g,
        (m, a, b, i, c) =>
          a
            ? a
            : b
              ? `<strong>${b}</strong>`
              : i
                ? `<em>${i}</em>`
                : `<code>${c}</code>`,
      );
  let html = "",
    list = "",
    para = [];
  const flush = () => {
    if (para.length) html += `<p>${para.join("<br>")}</p>`;
    para = [];
    if (list) html += `</${list}>`;
    list = "";
  };
  for (const line of text.split(/\r?\n/)) {
    const h = line.match(/^#{1,4}\s+(.*)/);
    const li = line.match(/^\s*(?:([-*+])|\d+[.)])\s+(.*)/);
    if (h) {
      flush();
      html += `<h3>${inline(h[1])}</h3>`;
    } else if (li) {
      const tag = li[1] ? "ul" : "ol";
      if (para.length || list !== tag) {
        flush();
        list = tag;
        html += `<${tag}>`;
      }
      html += `<li>${inline(li[2])}</li>`;
    } else if (!line.trim()) flush();
    else {
      if (list) flush();
      para.push(inline(line));
    }
  }
  flush();
  return `<div class="md">${html}</div>`;
}
const recipeSelect = (recipes, selected) =>
  `<label>Rezept <select name="recipe_id"><option value="">– ohne –</option>${recipes.map((r) => `<option value="${r.id}" ${r.id === selected ? "selected" : ""}>${esc(r.name)}</option>`).join("")}</select></label>`;
// Zutaten werden nur angezeigt; gepflegt werden sie im Rezept
function recipeInfo(meal, recipe) {
  if (!recipe) return "";
  const saved = meal && meal.recipe_id === recipe.id;
  let body = "";
  if (!saved)
    body = '<p class="muted">Die Mengen erscheinen nach dem Speichern.</p>';
  else if (meal.persons === null)
    body = `<p class="muted">Für diesen Tag ist noch niemand anwesend. Trage zuerst die Anwesenheit ein.</p>
      <ul class="list">${meal.ingredients.map((i) => `<li>${esc(i.name)}</li>`).join("")}</ul>`;
  else if (meal.persons === 0)
    body = `<p class="muted">Zu dieser Mahlzeit ist niemand da (wegen Ankunft oder Abreise). Es werden keine Mengen eingekauft.</p>
      <ul class="list">${meal.ingredients.map((i) => `<li>${esc(i.name)}</li>`).join("")}</ul>`;
  else
    body = `<p class="muted">Für ${fmtNum(Math.round(meal.persons * 100) / 100)} Personen (mit Faktor)</p>
      <ul class="list">${meal.ingredients.map((i) => `<li><span class="main">${esc(i.name)}${i.quantity ? ` <span class="muted">· ${esc(i.quantity)}</span>` : ""}</span></li>`).join("")}</ul>`;
  return `${body}
    ${recipe.details ? markdown(recipe.details) : ""}
    ${recipe.link ? `<p><a href="${esc(recipe.link)}" target="_blank" rel="noopener">Zum Rezept</a></p>` : ""}`;
}
function openMealDialog(view, { meal, day, slot, days, people, recipes }) {
  const read = ROLE === "read";
  const dlg = document.createElement("dialog");
  dlg.className = "share-dialog";
  dlg.innerHTML = `<form class="stack">
    <div class="card-head dialog-head"><h2>${meal ? "Gericht" : "Neues Gericht"}</h2></div>
    <div class="row">
      <label>Tag ${daySelect("day", days, meal ? meal.day : day)}</label>
      <label>Mahlzeit <select name="slot">${SLOTS.map(([k, v]) => `<option value="${k}" ${k === (meal ? meal.slot : slot) ? "selected" : ""}>${v}</option>`).join("")}</select></label>
    </div>
    ${recipeSelect(recipes, meal ? meal.recipe_id : null)}
    <label data-name>Gericht <input name="description" maxlength="300" value="${meal ? esc(meal.description) : ""}"></label>
    <label>Wer kocht? <select name="who">${whoOptions(people, meal ? cookKey(meal) : null, "–")}</select></label>
    <label>Notizen <textarea name="details" rows="3" maxlength="2000">${meal ? esc(meal.details) : ""}</textarea></label>
    <div data-info></div>
    <div class="row end">
      ${meal && !read ? '<button type="button" class="btn danger" data-del>Löschen</button>' : ""}
      <button type="button" class="btn ghost" data-close>${read ? "Schließen" : "Abbrechen"}</button>
      ${read ? "" : '<button type="submit" class="btn">Speichern</button>'}
    </div>
  </form>`;
  document.body.append(dlg);
  const form = dlg.querySelector("form");
  const select = form.elements.recipe_id;
  const current = () => recipes.find((r) => r.id === Number(select.value));
  const update = () => {
    dlg.querySelector("[data-name]").hidden = Boolean(current());
    form.elements.description.required = !current();
    dlg.querySelector("[data-info]").innerHTML = recipeInfo(meal, current());
  };
  select.onchange = () => {
    if (!current() && meal && meal.recipe) form.elements.description.value = "";
    update();
  };
  update();
  if (read)
    form
      .querySelectorAll("input, select, textarea")
      .forEach((el) => (el.disabled = true));
  const done = () => {
    dlg.close();
    essen(view);
  };
  dlg.addEventListener("close", () => dlg.remove());
  dlg.querySelector("[data-close]").onclick = () => dlg.close();
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const { who, ...data } = formData(form);
    const recipe = current();
    // Mit Rezept heißt das Gericht wie das Rezept
    if (recipe)
      data.description =
        meal && meal.recipe_id === recipe.id ? meal.description : recipe.name;
    const ok = await quiet(
      act(meal ? "PATCH" : "POST", meal ? "/meals/" + meal.id : "/meals", {
        ...data,
        ...whoFields(who, "cook_id", "cook_group"),
      }),
    );
    if (ok) done();
  };
  const del = dlg.querySelector("[data-del]");
  if (del)
    del.onclick = async () => {
      const extra = meal.items.length
        ? " Seine Einkaufsartikel werden mit gelöscht."
        : "";
      if (!ask(`Gericht „${meal.description}“ löschen?${extra}`)) return;
      if (await quiet(act("DELETE", "/meals/" + meal.id))) done();
    };
  dlg.showModal();
}
const ingredientInputs = (i = {}) => `<div class="row nowrap" data-ing>
    <label class="mini">Menge <input data-f="amount" inputmode="decimal" value="${fmtNum(i.amount ?? null)}"></label>
    <label class="mini">Einheit <input data-f="unit" maxlength="20" list="units" value="${esc(i.unit || "")}"></label>
    <label>Zutat <input data-f="name" maxlength="150" value="${esc(i.name || "")}"></label>
    <button type="button" class="btn danger icon" data-ing-del aria-label="Zutat entfernen" title="Entfernen">${icon("trash")}</button>
  </div>`;
function recipeCard(recipes) {
  const r =
    recipes.find((x) => x.id === editingRecipe) ||
    (editingRecipe === "new"
      ? { name: "", persons: 4, link: "", details: "", items: [{}] }
      : null);
  const form = r
    ? `<form class="stack" id="recipeForm">
      <div class="row">
        <label class="grow2">Name <input name="name" maxlength="150" required value="${esc(r.name)}" placeholder="z. B. Frühstück"></label>
        <label class="mini">Für Personen <input name="persons" inputmode="decimal" required value="${fmtNum(r.persons)}"></label>
      </div>
      <div>
        <div id="ingredients">${r.items.map(ingredientInputs).join("")}</div>
        <button type="button" class="btn ghost" id="ingAdd">+ Zutat hinzufügen</button>
      </div>
      <datalist id="units">${["g", "kg", "ml", "l", "Stück", "EL", "TL", "Pck.", "Prise"].map((u) => `<option value="${u}">`).join("")}</datalist>
      <div class="row"><label>Link (https://) <input name="link" type="url" maxlength="500" value="${esc(r.link)}"></label></div>
      <div class="row"><label>Beschreibung <textarea name="details" rows="3" maxlength="2000">${esc(r.details)}</textarea></label></div>
      ${
        r.id
          ? `<div class="form-actions">${ibtn("trash", "Rezept löschen", { cls: "danger", attrs: 'id="recipeDel"' })}${ibtn("save", "Speichern", { type: "submit" })}</div>`
          : newActions("recipeCancel")
      }
    </form>`
    : "";
  return `<section class="card">
    ${plusHead("Rezepte", "recipeNew", editingRecipe === "new", "Neues Rezept")}
    <ul class="list">${recipes.map((x) => `<li><span class="main">${esc(x.name)} <span class="muted">· für ${fmtNum(x.persons)} Personen · ${x.items.length} Zutaten</span></span><button type="button" class="btn ghost icon" data-recipe="${x.id}" aria-label="${esc(x.name)} bearbeiten" title="Bearbeiten">${icon("edit")}</button></li>`).join("") || '<li class="muted">Noch keine Rezepte.</li>'}</ul>
    ${r ? `<dialog class="recipe-dialog">
    <div class="card-head dialog-head"><h2>${r.id ? "Rezept" : "Neues Rezept"}</h2>${r.id ? ibtn("close", "Schließen", { cls: "ghost", attrs: 'id="recipeClose"' }) : ""}</div>
    ${form}
    </dialog>` : ""}
  </section>`;
}
function wireRecipes(view, recipes) {
  const open = (v) => {
    editingRecipe = v;
    essen(view);
  };
  view
    .querySelectorAll("[data-recipe]")
    .forEach((b) => (b.onclick = () => open(editingRecipe === Number(b.dataset.recipe) ? null : Number(b.dataset.recipe))));
  if ($("#recipeNew")) $("#recipeNew").onclick = () => open(editingRecipe === "new" ? null : "new");
  const form = $("#recipeForm");
  if (!form) return;
  const dlg = form.closest("dialog");
  dlg.oncancel = (ev) => {
    ev.preventDefault();
    open(null);
  };
  if ($("#recipeClose")) $("#recipeClose").onclick = () => open(null);
  if (!dlg.open) dlg.showModal();
  const wireDel = () =>
    form
      .querySelectorAll("[data-ing-del]")
      .forEach((b) => (b.onclick = () => b.closest("[data-ing]").remove()));
  wireDel();
  $("#ingAdd").onclick = () => {
    $("#ingredients").insertAdjacentHTML("beforeend", ingredientInputs());
    wireDel();
  };
  if ($("#recipeCancel")) $("#recipeCancel").onclick = () => open(null);
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const items = [...form.querySelectorAll("[data-ing]")]
      .map((row) =>
        Object.fromEntries(
          [...row.querySelectorAll("[data-f]")].map((i) => [
            i.dataset.f,
            i.value.trim(),
          ]),
        ),
      )
      .filter((i) => i.name || i.amount);
    const isNew = editingRecipe === "new";
    const ok = await quiet(
      act(
        isNew ? "POST" : "PUT",
        isNew ? "/recipes" : `/recipes/${editingRecipe}`,
        { ...formData(form), items },
      ),
    );
    if (ok) open(null);
  };
  if ($("#recipeDel"))
    $("#recipeDel").onclick = async () => {
      const r = recipes.find((x) => x.id === editingRecipe);
      if (
        !ask(
          `Rezept „${r.name}“ löschen? Die Essen bleiben, ihre Zutaten aus dem Rezept entfallen.`,
        )
      )
        return;
      await quiet(act("DELETE", `/recipes/${r.id}`));
      open(null);
    };
}
async function essen(view) {
  const days = daysOf(EVENT);
  if (!days.length) {
    view.innerHTML = noDatesCard();
    return;
  }
  const [meals, people, recipes] = await Promise.all([
    api("GET", "/meals"),
    api("GET", "/participants"),
    api("GET", "/recipes"),
  ]);
  view.innerHTML = `
  <section class="card calendar-wrap" aria-label="Essensplan als Kalender">
    <h2 class="cal-title">Essensplan</h2>
    <p class="muted cal-note">Tippe auf + für ein neues Gericht oder auf ein Gericht, um es zu ändern.</p>
    <div class="cal-scroll"><table class="cal">
      <thead><tr><th scope="col">Tag</th>${SLOTS.map(([, v]) => `<th scope="col">${v}</th>`).join("")}</tr></thead>
      <tbody>${days
        .map(
          (d) =>
            `<tr><th scope="row">${dayLabel(d)}</th>${SLOTS.map(
              ([k, v]) =>
                `<td data-cell="${d}|${k}">${meals
                  .filter((m) => m.day === d && m.slot === k)
                  .map(mealCell)
                  .join(
                    "",
                  )}<button type="button" class="btn ghost cell-add" aria-label="${v} am ${dayLabel(d)} hinzufügen">+</button></td>`,
            ).join("")}</tr>`,
        )
        .join("")}</tbody>
    </table></div>
  </section>
  ${recipeCard(recipes)}`;
  wireRecipes(view, recipes);

  // Klick irgendwo ins Feld: Gericht öffnen oder neu anlegen
  view.querySelectorAll("[data-cell]").forEach(
    (td) =>
      (td.onclick = (ev) => {
        if (ev.target.closest("a")) return;
        const item = ev.target.closest(".item");
        const id =
          item && Number(item.querySelector("[data-meal]").dataset.meal);
        const [day, slot] = td.dataset.cell.split("|");
        if (!id && ROLE === "read") return;
        openMealDialog(view, {
          meal: meals.find((m) => m.id === id),
          day,
          slot,
          days,
          people,
          recipes,
        });
      }),
  );
}
