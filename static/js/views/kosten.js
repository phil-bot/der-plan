"use strict";
// ---------- Kosten ----------
async function kosten(view) {
  const s = await api("GET", "/costs");
  const people = s.persons;
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const catNames = Object.fromEntries(s.categories.map((c) => [c.id, c.name]));
  view.innerHTML = `
  <div class="grid">
    <section class="card wide">
      <div class="card-head">
        <h2>Ausgaben</h2>
        <button type="button" class="btn icon" id="expPlus" aria-expanded="${expFormOpen}" aria-label="Neue Ausgabe" title="Neue Ausgabe">${icon("add")}</button>
      </div>
      ${expFormOpen ? newExpense(s, names) : ""}
      ${s.expenses.length || s.rides.some((r) => r.amount_cents) ? `<ul class="list">${s.expenses.map((e) => expenseRow(e, s, names, catNames)).join("")}${s.rides.filter((r) => r.amount_cents).map((r) => rideCost(r, names)).join("")}</ul>` : '<p class="muted">Noch keine Ausgaben.</p>'}
    </section>
    <section class="card">
      <h2>Ausgleich</h2>
      ${s.unassigned_cents ? `<p class="error">${eur(s.unassigned_cents)} nicht verteilt: In der Kategorie haben alle Beteiligten Faktor/Personen 0.</p>` : ""}
      ${s.transfers.length ? `<ul class="list">${s.transfers.map((t) => `<li><span class="main">${esc(t.from)} zahlt an ${esc(t.to)}</span><span class="amt">${eur(t.amount_cents)}</span></li>`).join("")}</ul>` : '<p class="muted">Alles ausgeglichen.</p>'}
    </section>
    <section class="card">
      <h2>Salden</h2>
      <ul class="list">${s.balances.map((b) => `<li><span class="main">${esc(b.name)}</span><span class="amt ${b.balance_cents >= 0 ? "pos" : "neg"}">${eur(b.balance_cents)}</span></li>`).join("")}</ul>
      <p class="muted">Positiv = bekommt Geld zurück, negativ = schuldet.</p>
    </section>
    <section class="card wide">
      <div class="card-head">
        <h2>Kategorien und Verteilung</h2>
        <button type="button" class="btn icon" id="catPlus" aria-expanded="${catFormOpen}" aria-label="Neue Kategorie anlegen" title="Neue Kategorie">${icon("add")}</button>
      </div>
      ${
        catFormOpen
          ? `<form class="row add-row" id="newCat">
        <label class="grow2">Name der Kategorie <input name="name" maxlength="80" required autofocus></label>
        ${ibtn("add", "Anlegen", { type: "submit" })}
        ${ibtn("close", "Abbrechen", { cls: "ghost", attrs: 'id="catCancel"' })}
      </form>`
          : ""
      }
      <p class="muted">Namen antippen, um Teilnehmer zu wählen oder abzuwählen. Änderungen werden sofort gespeichert.
        Bei <em>Nach Anwesenheitstagen</em> zahlt jeder pro Anwesenheitstag denselben Anteil.</p>
      ${s.categories.map((c) => catBox(c, people)).join("")}
    </section>
  </div>`;
  $("#expPlus").onclick = () => {
    expFormOpen = !expFormOpen;
    kosten(view);
  };
  const form = $("#expForm");
  if (form) {
    const sync = () => {
      const travel = form.category_id.value === "travel";
      const ride = travel && form.ride.value !== "";
      const show = (name, on) => {
        form[name].disabled = !on;
        form[name].closest("label").hidden = !on;
      };
      show("ride", travel);
      show("split", ride);
      ["description", "payer_id", "incurred_on"].forEach((n) => show(n, !ride));
    };
    form.category_id.onchange = form.ride.onchange = sync;
    sync();
    $("#expCancel").onclick = () => {
      expFormOpen = false;
      kosten(view);
    };
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      const { ride, split, ...body } = formData(form);
      if (ride) {
        expFormOpen = false;
        return saveRide(ride, { amount: body.amount, split });
      }
      if (body.category_id === "travel") {
        let cat = s.categories.find((c) => c.name === TRAVEL);
        if (!cat) {
          if (!(await quiet(act("POST", "/costs/categories", { name: TRAVEL })))) return;
          cat = (await api("GET", "/costs")).categories.find((c) => c.name === TRAVEL);
          await quiet(act("PUT", `/costs/categories/${cat.id}`, { participant_ids: people.map((p) => p.id) }));
        }
        body.category_id = cat.id;
      }
      if (await quiet(act("POST", "/costs/expenses", body))) expFormOpen = false;
      kosten(view);
    };
  }
  view.querySelectorAll("[data-exp-edit]").forEach((b) => (b.onclick = () => {
    editingExpense = editingExpense === Number(b.dataset.expEdit) ? null : Number(b.dataset.expEdit);
    kosten(view);
  }));
  view.querySelectorAll("[data-exp-form]").forEach((f) => (f.onsubmit = async (ev) => {
    ev.preventDefault();
    if (await quiet(act("PUT", "/costs/expenses/" + f.dataset.expForm, formData(f)))) editingExpense = null;
    kosten(view);
  }));
  view.querySelectorAll("[data-cat-edit]").forEach((b) => (b.onclick = () => {
    editingCat = editingCat === Number(b.dataset.catEdit) ? null : Number(b.dataset.catEdit);
    kosten(view);
  }));
  view.querySelectorAll("[data-cat-form]").forEach((f) => (f.onsubmit = async (ev) => {
    ev.preventDefault();
    if (await quiet(act("PUT", `/costs/categories/${f.dataset.catForm}`, formData(f)))) editingCat = null;
    kosten(view);
  }));
  view.querySelectorAll("[data-del-exp]").forEach(
    (b) =>
      (b.onclick = async () => {
        if (!ask("Ausgabe löschen?")) return;
        await quiet(act("DELETE", "/costs/expenses/" + b.dataset.delExp));
        kosten(view);
      }),
  );
  const saveRide = async (id, change) => {
    const r = s.rides.find((x) => x.id === Number(id));
    const body = { ...r, amount: r.amount_cents / 100, ...change };
    if (await quiet(act("PUT", "/rides/" + r.id, body))) editingRide = null;
    kosten(view);
  };
  view.querySelectorAll("[data-ride-edit]").forEach((b) => (b.onclick = () => {
    editingRide = editingRide === Number(b.dataset.rideEdit) ? null : Number(b.dataset.rideEdit);
    kosten(view);
  }));
  view.querySelectorAll("[data-ride-form]").forEach((f) => (f.onsubmit = (ev) => {
    ev.preventDefault();
    saveRide(f.dataset.rideForm, formData(f));
  }));
  view.querySelectorAll("[data-ride-clear]").forEach((b) => (b.onclick = () => {
    if (ask("Kosten dieser Fahrt entfernen? Die Fahrt bleibt bestehen.")) saveRide(b.dataset.rideClear, { amount: 0 });
  }));
  view.querySelectorAll("[data-cat-pill]").forEach(
    (b) =>
      (b.onclick = async () => {
        const cat = s.categories.find(
          (c) => c.id === Number(b.dataset.catPill),
        );
        const pid = Number(b.dataset.pid);
        const ids = cat.participant_ids.includes(pid)
          ? cat.participant_ids.filter((x) => x !== pid)
          : [...cat.participant_ids, pid];
        await quiet(
          act("PUT", `/costs/categories/${cat.id}`, { participant_ids: ids }),
        );
        kosten(view);
      }),
  );
  view.querySelectorAll("[data-mode]").forEach(
    (sel) =>
      (sel.onchange = async () => {
        await quiet(
          act("PUT", `/costs/categories/${sel.dataset.mode}`, {
            presence_mode: sel.value,
          }),
        );
        kosten(view);
      }),
  );
  view.querySelectorAll("[data-del-cat]").forEach(
    (b) =>
      (b.onclick = async () => {
        const cat = s.categories.find((c) => c.id === Number(b.dataset.delCat));
        if (!ask(`Kategorie „${cat.name}“ löschen?`)) return;
        await quiet(act("DELETE", `/costs/categories/${cat.id}`));
        kosten(view);
      }),
  );
  $("#catPlus").onclick = () => {
    catFormOpen = !catFormOpen;
    kosten(view);
  };
  const cf = $("#newCat");
  if (cf) {
    cf.onsubmit = async (ev) => {
      ev.preventDefault();
      const r = await quiet(
        act("POST", "/costs/categories", formData(ev.target)),
      );
      if (r) catFormOpen = false;
      kosten(view);
    };
    $("#catCancel").onclick = () => {
      catFormOpen = false;
      kosten(view);
    };
  }
}
const TRAVEL = "Fahrtkosten";
const SPLITS = [["riders", "Insassen inkl. Fahrer"], ["all", "alle Teilnehmer"]];
const rideTitle = (r, names) =>
  [`${r.direction === "hin" ? "Hinfahrt" : "Rückfahrt"} mit ${names[r.driver_id] || "?"}`, r.origin, r.time].filter(Boolean).join(", ");
const euroInput = (cents) => (cents / 100).toFixed(2).replace(".", ",");
let expFormOpen = false;
let editingExpense = null;
let editingRide = null;
let editingCat = null;
function newExpense(s, names) {
  const cats = s.categories.filter((c) => c.name !== TRAVEL).map((c) => [c.id, esc(c.name)]);
  const rides = s.rides.filter((r) => !r.amount_cents).map((r) => [r.id, esc(rideTitle(r, names))]);
  return `${s.persons.length ? "" : '<p class="muted">Lege zuerst Teilnehmer unter „Teilnehmer &amp; Anwesenheit“ an.</p>'}
  <form class="row add-row" id="expForm">
    ${choice("Kategorie", "category_id", "", [...cats, ["travel", TRAVEL]])}
    ${choice("Fahrt", "ride", "", [["", "ohne Fahrt"], ...rides])}
    ${field("Beschreibung", "description", "", 'maxlength="200" required')}
    ${field("Betrag (€)", "amount", "", 'inputmode="decimal" required')}
    ${choice("Verteilen auf", "split", "riders", SPLITS)}
    <label>Bezahlt von <select name="payer_id" required>${participantOptions(s.persons, null, "–")}</select></label>
    ${field("Datum", "incurred_on", "", 'type="date"')}
    ${ibtn("save", "Speichern", { type: "submit" })}
    ${ibtn("close", "Abbrechen", { cls: "ghost", attrs: 'id="expCancel"' })}
  </form>`;
}
// Zeile mit Stift; das Bearbeiten-Formular erscheint darunter
const costLine = (title, info, cents, attrs, form) =>
  `<li class="cost"><span class="main">${esc(title)}<br><span class="muted">${info}</span></span><span class="amt">${eur(cents)}</span>${ibtn("edit", "Bearbeiten", { cls: "ghost", attrs })}${form}</li>`;
function expenseRow(e, s, names, catNames) {
  const form = e.id !== editingExpense ? "" : `<form class="row" data-exp-form="${e.id}">
    ${field("Beschreibung", "description", e.description, 'maxlength="200" required')}
    ${field("Betrag (€)", "amount", euroInput(e.amount_cents), 'inputmode="decimal" required')}
    ${choice("Kategorie", "category_id", e.category_id, s.categories.map((c) => [c.id, esc(c.name)]))}
    <label>Bezahlt von <select name="payer_id" required>${participantOptions(s.persons, e.payer_id, "–")}</select></label>
    ${field("Datum", "incurred_on", e.incurred_on, 'type="date"')}
    ${ibtn("trash", "Ausgabe löschen", { cls: "danger", attrs: `data-del-exp="${e.id}"` })}
    ${ibtn("save", "Speichern", { type: "submit" })}
  </form>`;
  return costLine(e.description, `${esc(catNames[e.category_id])} · ${esc(names[e.payer_id] || "?")} · ${esc(e.incurred_on)}`, e.amount_cents, `data-exp-edit="${e.id}"`, form);
}
function rideCost(r, names) {
  const form = r.id !== editingRide ? "" : `<form class="row" data-ride-form="${r.id}">
    ${field("Betrag (€)", "amount", euroInput(r.amount_cents), 'inputmode="decimal" required')}
    ${choice("Verteilen auf", "split", r.split, SPLITS)}
    ${ibtn("trash", "Kosten entfernen", { cls: "danger", attrs: `data-ride-clear="${r.id}"` })}
    ${ibtn("save", "Speichern", { type: "submit" })}
  </form>`;
  return costLine(rideTitle(r, names), `Fahrtkosten, ${r.split === "all" ? "auf alle umgelegt" : "auf die Insassen verteilt"}`, r.amount_cents, `data-ride-edit="${r.id}"`, form);
}
function catBox(c, people) {
  return `
  <div class="cat">
    <div class="cat-head">
      <strong class="cat-name">${esc(c.name)}</strong>
      <select class="cat-mode" data-mode="${c.id}" aria-label="Verteilung für ${esc(c.name)}">${MODES.map(([k, v]) => `<option value="${k}" ${k === c.presence_mode ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>
      ${ibtn("edit", "Bearbeiten", { cls: "ghost", attrs: `data-cat-edit="${c.id}"` })}
    </div>
    ${c.id !== editingCat ? "" : `<form class="row add-row" data-cat-form="${c.id}">
      ${field("Name", "name", c.name, 'maxlength="80" required')}
      ${ibtn("trash", "Kategorie löschen", { cls: "danger", attrs: `data-del-cat="${c.id}"` })}
      ${ibtn("save", "Speichern", { type: "submit" })}
    </form>`}
    <div class="pills">${people.map((p) => `<button type="button" class="pill" aria-pressed="${c.participant_ids.includes(p.id)}" data-cat-pill="${c.id}" data-pid="${p.id}">${esc(p.name)}</button>`).join("")}</div>
    ${c.participant_ids.length ? "" : '<p class="error">Niemand ausgewählt. Diese Kategorie verteilt nichts.</p>'}
  </div>`;
}
