"use strict";
let planFormOpen = null; // Pfad, dessen Neu-Formular offen ist
let editingPlan = null; // Eintrag im Bearbeiten-Modus
let pickingPlan = null; // Eintrag mit offener Personenauswahl

// Gemeinsame Ansicht: Einträge mit Stammdaten, Zuordnungen und freien Plätzen
async function planView(view, cfg) {
  const [people, items] = await Promise.all([api("GET", "/participants"), api("GET", cfg.path)]);
  const person = (id) => people.find((p) => p.id === id);
  const assigned = (p, list) =>
    list.flatMap((i) => i.members).reduce((n, m) => n + (m.participant_id === p.id ? m.persons : 0), 0);
  // Noch nicht verplante Personen (Fahrer zählen als verplant)
  const rest = (p, item) => {
    const list = cfg.peers(items, item);
    const driving = list.some((i) => i.driver_id === p.id) ? 1 : 0;
    return Math.max(places(p) - assigned(p, list) - driving, 0);
  };
  const form = (item, extra = "", actions = ibtn("save", "Speichern", { type: "submit" })) =>
    `<form class="row" data-item="${item.id || ""}">${cfg.fields(item, people)}${extra}${actions}</form>`;
  const card = (item) => {
    const key = `${cfg.path}:${item.id}`;
    const seated = item.members.flatMap((m) => Array(m.persons).fill(person(m.participant_id)));
    const free = cfg.capacity(item) - seated.length;
    const open = people.filter((p) => p.id !== item.driver_id && rest(p, item));
    const editor = ibtn("trash", `${cfg.name} löschen`, { cls: "danger", attrs: `data-delete="${item.id}"` });
    return `<section class="card">
      <div class="card-head"><h2>${esc(cfg.title(item, person))}</h2>${ibtn("edit", "Bearbeiten", { cls: "ghost", attrs: `data-edit="${key}"` })}</div>
      ${editingPlan === key ? form(item, editor) : ""}
      <p class="${free < 0 ? "error" : "muted"}">${free < 0 ? `Überbelegt um ${-free}` : `${free} von ${cfg.capacity(item)} Plätzen frei`}</p>
      <div class="slots">${seated.map((p) => `<button type="button" class="pill" aria-pressed="true" data-remove="${item.id}" data-pid="${p.id}" title="Einen Platz freigeben" aria-label="${esc(p.name)}: einen Platz freigeben">${esc(p.name)} ×</button>`).join("")}${
        `<button type="button" class="pill free" data-pick-slot="${key}" aria-label="Platz belegen">+</button>`.repeat(Math.max(free, 0))}</div>
      ${pickingPlan === key && free > 0 ? `<div class="slots picker"><span class="muted">Wer bekommt den Platz?</span>${
        open.map((p) => {
          const n = rest(p, item);
          return `<button type="button" class="pill" data-add="${item.id}" data-pid="${p.id}">${esc(p.name)}${n > 1 ? ` <span class="badge">${n}</span>` : ""}</button>`;
        }).join("") || '<span class="muted">Alle sind verplant.</span>'
      }${ibtn("close", "Auswahl schließen", { cls: "ghost", attrs: 'data-pick-slot=""' })}</div>` : ""}
    </section>`;
  };
  view.innerHTML = `<div class="plan">
    <section class="card">${plusHead(cfg.add, "planPlus", planFormOpen === cfg.path, cfg.add)}${planFormOpen === cfg.path ? form(cfg.empty, "", newActions("planCancel")) : ""}${cfg.summary(people, items, assigned)}</section>
    ${items.map(card).join("")}</div>`;

  const send = async (method, path, body) => {
    const ok = await quiet(act(method, path, body));
    if (ok && !path.endsWith("/members")) editingPlan = null;
    if (ok && method === "POST") planFormOpen = null;
    planView(view, cfg);
  };
  $("#planPlus").onclick = () => {
    planFormOpen = planFormOpen === cfg.path ? null : cfg.path;
    planView(view, cfg);
  };
  if ($("#planCancel")) $("#planCancel").onclick = () => $("#planPlus").click();
  view.querySelectorAll("[data-item]").forEach((f) => (f.onsubmit = (ev) => {
    ev.preventDefault();
    const id = f.dataset.item;
    send(id ? "PUT" : "POST", cfg.path + (id ? "/" + id : ""), formData(f));
  }));
  view.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => {
    editingPlan = editingPlan === b.dataset.edit ? null : b.dataset.edit || null;
    planView(view, cfg);
  }));
  view.querySelectorAll("[data-pick-slot]").forEach((b) => (b.onclick = () => {
    pickingPlan = b.dataset.pickSlot || null;
    planView(view, cfg);
  }));
  // Jeder Tipp belegt bzw. räumt genau einen Platz
  const step = (id, pid, delta) => {
    const item = items.find((i) => i.id === Number(id));
    const member = item.members.find((m) => m.participant_id === Number(pid));
    send("PUT", `${cfg.path}/${item.id}/members`, { participant_id: pid, persons: (member ? member.persons : 0) + delta });
  };
  view.querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => {
    b.disabled = true;
    step(b.dataset.add, b.dataset.pid, 1);
  }));
  view.querySelectorAll("[data-remove]").forEach((b) => (b.onclick = () => {
    b.disabled = true;
    step(b.dataset.remove, b.dataset.pid, -1);
  }));
  view.querySelectorAll("[data-delete]").forEach((b) => (b.onclick = () => {
    if (ask(`${cfg.name} löschen?`)) send("DELETE", `${cfg.path}/${b.dataset.delete}`);
  }));
}

const openList = (label, people, count) => {
  const open = people.map((p) => [p.name, count(p)]).filter(([, n]) => n > 0);
  return `<p class="muted">${label}: ${open.map(([name, n]) => `${esc(name)} (${n})`).join(", ") || "niemand"}</p>`;
};

function zimmer(view) {
  return planView(view, {
    path: "/rooms",
    name: "Zimmer",
    add: "Neues Zimmer",
    empty: { name: "", beds: 2 },
    fields: (r) => field("Name", "name", r.name, 'maxlength="80" required') + field("Betten", "beds", r.beds, 'type="number" min="1" max="99" required'),
    title: (r) => r.name,
    capacity: (r) => r.beds,
    peers: (items) => items,
    summary: (people, items, assigned) => openList("Ohne Bett", people, (p) => places(p) - assigned(p, items)),
  });
}

function fahrten(view) {
  const way = (d) => (d === "hin" ? "Hinfahrt" : "Rückfahrt");
  return planView(view, {
    path: "/rides",
    name: "Fahrt",
    add: "Neue Fahrt",
    empty: { driver_id: null, direction: "hin", origin: "", time: "", seats: 3 },
    fields: (r, people) =>
      `<label>Fahrer <select name="driver_id" required>${participantOptions(people, r.driver_id, "–")}</select></label>` +
      choice("Richtung", "direction", r.direction, [["hin", "Hin"], ["rueck", "Rück"]]) +
      field("Abfahrtsort", "origin", r.origin, 'maxlength="120"') +
      field("Zeit", "time", r.time, 'maxlength="40" placeholder="z. B. Di 14:00"') +
      field("Freie Plätze", "seats", r.seats, 'type="number" min="0" max="60" required'),
    title: (r, person) => [`${way(r.direction)} mit ${person(r.driver_id).name}`, r.origin, r.time].filter(Boolean).join(", "),
    capacity: (r) => r.seats,
    peers: (items, item) => items.filter((i) => i.direction === item.direction),
    summary: (people, items, assigned) =>
      ["hin", "rueck"].map((d) => {
        const list = items.filter((i) => i.direction === d);
        return openList(`Ohne Platz (${way(d)})`, people, (p) =>
          list.some((i) => i.driver_id === p.id) ? 0 : places(p) - assigned(p, list));
      }).join(""),
  });
}
