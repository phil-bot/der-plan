"use strict";
// Der Zugang ist der Magic-Link (?t=...) in der Adresszeile. Er bleibt dort stehen.
// Es gibt keine Liste und keine Übersicht von Veranstaltungen, auch nicht im Browser.
const TOKEN = new URLSearchParams(location.search).get("t") || "";
let ROLE = "";
let EVENT = null;
let current = "kosten";
let selectedMeal = null; // Gericht mit offenen Details
let editingWish = null; // Wunsch im Bearbeiten-Modus
let editingPart = null; // Teilnehmer im Bearbeiten-Modus
let catFormOpen = false; // Formular "Neue Kategorie" offen
let listFormOpen = false; // Formular "Neue Liste" offen
let editingList = null; // Liste im Umbenennen-Modus
let activeList = null; // gewählte Liste (Unterreiter)
let editingShop = null; // Artikel im Bearbeiten-Modus (Einkauf und Essen)
let packPerson = null; // Filter "Wer bringt es mit?": "p:<id>" oder "g:<Gruppe>"

const TABS = [
  ["kosten", "Kosten"], ["einkauf", "Einkauf"], ["essen", "Essen"], ["wuensche", "Listen"],
  ["anwesenheit", "Teilnehmer & Anwesenheit"], ["einstellungen", "Einstellungen"],
];
const SLOTS = [["morgens", "Morgens"], ["mittags", "Mittags"], ["kuchen", "Kuchen"], ["abends", "Abends"]];
const MODES = [
  ["none", "Alle Ausgewählten teilen gleich"],
  ["presence_days", "Nach Anwesenheitstagen"],
];
const slotName = (k) => (SLOTS.find(([v]) => v === k) || [k, k])[1];
const modeName = (k) => (MODES.find(([v]) => v === k) || [k, k])[1];

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const eur = (cents) => (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const ask = (msg) => window.confirm(msg);

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 2800);
}
async function api(method, path, body) {
  const res = await fetch("/api" + path, {
    method,
    headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Fehler " + res.status);
  return data;
}
async function act(method, path, body) {
  try { return await api(method, path, body); } catch (e) { toast(e.message); throw e; }
}
const quiet = (p) => p.catch(() => null); // Fehler wurden schon als Hinweis angezeigt
const formData = (form) => Object.fromEntries(new FormData(form).entries());

// ---------- Datum und Auswahl-Hilfen ----------
function fmtDay(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fmtDE(iso) {
  const [y, m, d] = String(iso).split("-");
  return `${d}.${m}.${y}`;
}
function daysOf(ev) {
  if (!ev || !ev.date_from || !ev.date_to) return [];
  const out = [];
  const d = new Date(ev.date_from + "T00:00");
  const end = new Date(ev.date_to + "T00:00");
  while (d <= end && out.length < 62) { out.push(fmtDay(d)); d.setDate(d.getDate() + 1); }
  return out;
}
function dayLabel(iso) {
  return new Date(iso + "T00:00").toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
}
function daySelect(name, days, selected) {
  // Ein Tag außerhalb des Zeitraums bleibt auswählbar, damit er beim Speichern nicht still verrutscht
  const list = selected && !days.includes(selected) ? [...days, selected].sort() : days;
  return `<select name="${name}">${list.map((d) => `<option value="${d}" ${d === selected ? "selected" : ""}>${dayLabel(d)}</option>`).join("")}</select>`;
}
function participantOptions(list, selected, emptyLabel) {
  return (emptyLabel !== null ? `<option value="">${esc(emptyLabel)}</option>` : "") +
    list.map((p) => `<option value="${p.id}" ${p.id === selected ? "selected" : ""}>${esc(p.name)}${p.group_name ? ` (${esc(p.group_name)})` : ""}</option>`).join("");
}
function noDatesCard() {
  return `<section class="card"><h2>Zeitraum fehlt</h2>
    <p>Diese Ansicht braucht den Zeitraum der Veranstaltung. Lege ihn unter Einstellungen fest.</p>
    <button class="btn" type="button" data-goto="einstellungen" data-allow-read>Zu den Einstellungen</button></section>`;
}

// ---------- Tabs und Ansicht ----------
function renderTabs() {
  $("#tabs").innerHTML = TABS.map(([k, label]) =>
    `<button role="tab" data-tab="${k}" aria-selected="${k === current}">${label}</button>`).join("");
}
// ---------- Ansichten neu laden (automatische Aktualisierung) ----------
const RENDERERS = { kosten, einkauf, essen, wuensche, anwesenheit, einstellungen };
async function renderView(view) {
  await RENDERERS[current](view);
  view.querySelectorAll("[data-goto]").forEach((b) => (b.onclick = () => show(b.dataset.goto)));
  if (ROLE === "read") {
    // Nur-Lesen: alles deaktivieren, außer ausdrücklich erlaubten Bedienelementen
    view.querySelectorAll("input:not([data-allow-read]), select:not([data-allow-read]), textarea:not([data-allow-read]), button:not([data-allow-read]):not([data-goto]):not([data-meal])")
      .forEach((el) => (el.disabled = true));
  }
}
async function show(tab) {
  current = tab;
  renderTabs();
  const view = $("#view");
  view.innerHTML = '<p class="muted">Lade…</p>';
  try {
    await renderView(view);
  } catch (e) {
    view.innerHTML = `<p class="error">${esc(e.message)}</p>`;
  }
}
function hasUnsavedInput(view) {
  return [...view.querySelectorAll("input, select, textarea")].some((el) => {
    if (el.tagName === "SELECT") {
      const def = [...el.options].find((o) => o.defaultSelected) || el.options[0];
      return el.value !== (def ? def.value : "");
    }
    if (el.type === "checkbox" || el.type === "radio") return el.checked !== el.defaultChecked;
    if (el.type === "file") return el.files.length > 0;
    return el.value !== el.defaultValue;
  });
}
let refreshing = false;
async function refreshIfIdle() {
  const view = $("#view");
  if (!EVENT || refreshing || document.hidden || !RENDERERS[current]) return;
  if (document.querySelector("dialog[open]") || view.querySelector("details[open]")) return;
  const focused = document.activeElement;
  if (focused && view.contains(focused) && ["INPUT", "SELECT", "TEXTAREA"].includes(focused.tagName)) return;
  if (hasUnsavedInput(view)) return; // nie etwas ersetzen, das gerade getippt wird
  refreshing = true;
  const y = window.scrollY;
  try {
    await renderView(view);
    window.scrollTo(0, y);
  } catch {
    // Verbindung weg oder Sitzung beendet: die nächste Aktion zeigt den Fehler
  } finally {
    refreshing = false;
  }
}

// ---------- Teilen ----------
function currentLink() {
  return `${location.origin}${location.pathname}?t=${encodeURIComponent(TOKEN)}`;
}
function shareButton() {
  return '<button type="button" class="btn ghost" data-share-open data-allow-read>Teilen</button>';
}
async function copyText(text, input) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* weiter mit dem Ausweichweg */ }
  input.focus();
  input.select();
  try { return document.execCommand("copy"); } catch { return false; }
}
function linkBlock(title, url, note) {
  const native = typeof navigator.share === "function" ? '<button type="button" class="btn ghost" data-native data-allow-read>Teilen …</button>' : "";
  return `<div class="share-link stack" data-title="${esc(title)}">
    <label>${esc(title)} <input type="text" readonly value="${esc(url)}" data-allow-read></label>
    <p class="muted">${esc(note)}</p>
    <div class="row"><button type="button" class="btn" data-copy data-allow-read>Kopieren</button>${native}</div>
    <p class="muted" data-status aria-live="polite"></p>
  </div>`;
}
// Beide Links untereinander: im Teilen-Dialog der Kopfzeile und in den Einstellungen (ohne Popup)
function shareHtml() {
  const write = ROLE === "write";
  const readUrl = write ? EVENT.read_url : currentLink();
  const parts = [];
  if (write) parts.push(linkBlock("Bearbeiten-Link", currentLink(), "Wer diesen Link hat, kann alles ändern. Nur an Personen weitergeben, die mitplanen sollen."));
  if (readUrl) parts.push(linkBlock("Lese-Link", readUrl, "Dieser Link zeigt alles, ändert aber nichts."));
  else parts.push('<div class="share-link stack"><strong>Lese-Link</strong><p class="muted">Dieser Lese-Link wurde in einer älteren Version erzeugt und kann nicht mehr angezeigt werden. Erstelle einen neuen.</p></div>');
  if (write) {
    parts.push(`<div class="row"><button type="button" class="btn ghost" data-new-read>${readUrl ? "Neuen Lese-Link erstellen" : "Lese-Link erstellen"}</button></div>
      <p class="muted">Ein neuer Lese-Link macht den bisherigen ungültig.</p>`);
  }
  return parts.join("");
}
function renderShare(container) {
  container.innerHTML = shareHtml();
  container.querySelectorAll(".share-link").forEach((box) => {
    const input = box.querySelector("input");
    if (!input) return;
    const status = box.querySelector("[data-status]");
    input.addEventListener("focus", () => input.select());
    box.querySelector("[data-copy]").onclick = async () => {
      const ok = await copyText(input.value, input);
      status.textContent = ok ? "Link kopiert." : "Kopieren ging nicht. Der Link ist markiert, bitte selbst kopieren.";
    };
    const native = box.querySelector("[data-native]");
    if (native) native.onclick = () => navigator.share({ title: EVENT ? EVENT.name : "DER PLAN", url: input.value }).catch(() => {});
  });
  const nb = container.querySelector("[data-new-read]");
  if (nb) nb.onclick = async () => {
    if (EVENT.read_url && !ask("Ein neuer Lese-Link macht den bisherigen Lese-Link ungültig. Fortfahren?")) return;
    const r = await quiet(act("POST", "/event/share-link"));
    if (!r) return;
    EVENT.read_url = r.url;
    renderShare(container);
  };
}
async function openShareDialog() {
  if (ROLE === "write") {  // aktuellen Lese-Link holen, falls ihn jemand anderes inzwischen erneuert hat
    const fresh = await quiet(api("GET", "/event"));
    if (fresh) EVENT = fresh;
  }
  const dlg = document.createElement("dialog");
  dlg.className = "share-dialog";
  dlg.innerHTML = `<form method="dialog" class="stack">
    <h2>Teilen</h2>
    <div class="stack" data-share-body></div>
    <div class="row"><button type="submit" class="btn ghost">Schließen</button></div>
  </form>`;
  document.body.append(dlg);
  dlg.addEventListener("close", () => dlg.remove());
  renderShare(dlg.querySelector("[data-share-body]"));
  dlg.showModal();
}
function onDocClick(ev) {
  if (ev.target.closest("[data-share-open]")) openShareDialog();
}

// ---------- Kosten ----------
async function kosten(view) {
  const s = await api("GET", "/costs");
  const people = s.persons;
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const catNames = Object.fromEntries(s.categories.map((c) => [c.id, c.name]));
  view.innerHTML = `
  <div class="grid">
    <section class="card">
      <h2>Neue Ausgabe</h2>
      ${people.length ? "" : '<p class="muted">Lege zuerst Teilnehmer unter „Teilnehmer &amp; Anwesenheit“ an.</p>'}
      ${s.categories.length ? "" : '<p class="muted">Lege zuerst unten unter „Kategorien und Verteilung“ eine Kategorie an.</p>'}
      <form class="row" id="expForm">
        <label>Beschreibung <input name="description" maxlength="200" required></label>
        <label>Betrag (€) <input name="amount" inputmode="decimal" required></label>
        <label>Kategorie <select name="category_id" required>${s.categories.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label>
        <label>Bezahlt von <select name="payer_id" required>${participantOptions(people, null, "–")}</select></label>
        <label>Datum <input name="incurred_on" type="date"></label>
        <button class="btn" type="submit">Speichern</button>
      </form>
    </section>
    <section class="card">
      <h2>Ausgleich</h2>
      ${s.transfers.length ? `<ul class="list">${s.transfers.map((t) => `<li><span class="main">${esc(t.from)} zahlt an ${esc(t.to)}</span><span class="amt">${eur(t.amount_cents)}</span></li>`).join("")}</ul>` : '<p class="muted">Alles ausgeglichen.</p>'}
    </section>
    <section class="card">
      <h2>Salden</h2>
      <ul class="list">${s.balances.map((b) => `<li><span class="main">${esc(b.name)}</span><span class="amt ${b.balance_cents >= 0 ? "pos" : "neg"}">${eur(b.balance_cents)}</span></li>`).join("")}</ul>
      <p class="muted">Positiv = bekommt Geld zurück, negativ = schuldet.</p>
    </section>
    <section class="card">
      <h2>Ausgaben</h2>
      ${s.expenses.length ? `<ul class="list">${s.expenses.map((e) => `<li><span class="main">${esc(e.description)}<br><span class="muted">${esc(catNames[e.category_id])} · ${esc(names[e.payer_id] || "?")} · ${esc(e.incurred_on)}</span></span><span class="amt">${eur(e.amount_cents)}</span><button class="btn danger" data-del-exp="${e.id}" aria-label="Ausgabe ${esc(e.description)} löschen">✕</button></li>`).join("")}</ul>` : '<p class="muted">Noch keine Ausgaben.</p>'}
    </section>
    <section class="card" style="grid-column:1/-1">
      <div class="card-head">
        <h2>Kategorien und Verteilung</h2>
        <button type="button" class="btn plus" id="catPlus" aria-expanded="${catFormOpen}" aria-label="Neue Kategorie anlegen">+</button>
      </div>
      ${catFormOpen ? `<form class="row add-row" id="newCat">
        <label class="grow2">Name der Kategorie <input name="name" maxlength="80" required autofocus></label>
        <button class="btn" type="submit">Anlegen</button>
        <button class="btn ghost" type="button" id="catCancel">Abbrechen</button>
      </form>` : ""}
      <p class="muted">Namen antippen, um Teilnehmer zu wählen oder abzuwählen. Änderungen werden sofort gespeichert.
        Bei <em>Nach Anwesenheitstagen</em> zahlt jeder pro Anwesenheitstag denselben Anteil.</p>
      ${s.categories.map((c) => catBox(c, people)).join("")}
    </section>
  </div>`;
  $("#expForm").onsubmit = async (ev) => {
    ev.preventDefault();
    await quiet(act("POST", "/costs/expenses", formData(ev.target)));
    kosten(view);
  };
  view.querySelectorAll("[data-del-exp]").forEach((b) => (b.onclick = async () => {
    await quiet(act("DELETE", "/costs/expenses/" + b.dataset.delExp));
    kosten(view);
  }));
  view.querySelectorAll("[data-cat-pill]").forEach((b) => (b.onclick = async () => {
    const cat = s.categories.find((c) => c.id === Number(b.dataset.catPill));
    const pid = Number(b.dataset.pid);
    const ids = cat.participant_ids.includes(pid) ? cat.participant_ids.filter((x) => x !== pid) : [...cat.participant_ids, pid];
    await quiet(act("PUT", `/costs/categories/${cat.id}`, { participant_ids: ids }));
    kosten(view);
  }));
  view.querySelectorAll("[data-mode]").forEach((sel) => (sel.onchange = async () => {
    await quiet(act("PUT", `/costs/categories/${sel.dataset.mode}`, { presence_mode: sel.value }));
    kosten(view);
  }));
  view.querySelectorAll("[data-del-cat]").forEach((b) => (b.onclick = async () => {
    const cat = s.categories.find((c) => c.id === Number(b.dataset.delCat));
    if (!ask(`Kategorie „${cat.name}“ löschen?`)) return;
    await quiet(act("DELETE", `/costs/categories/${cat.id}`));
    kosten(view);
  }));
  $("#catPlus").onclick = () => { catFormOpen = !catFormOpen; kosten(view); };
  const cf = $("#newCat");
  if (cf) {
    cf.onsubmit = async (ev) => {
      ev.preventDefault();
      const r = await quiet(act("POST", "/costs/categories", formData(ev.target)));
      if (r) catFormOpen = false;
      kosten(view);
    };
    $("#catCancel").onclick = () => { catFormOpen = false; kosten(view); };
  }
}
function catBox(c, people) {
  return `
  <div class="cat">
    <div class="cat-head">
      <strong class="cat-name">${esc(c.name)}</strong>
      <select class="cat-mode" data-mode="${c.id}" aria-label="Verteilung für ${esc(c.name)}">${MODES.map(([k, v]) => `<option value="${k}" ${k === c.presence_mode ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>
      <button type="button" class="btn danger" data-del-cat="${c.id}" aria-label="Kategorie ${esc(c.name)} löschen">Löschen</button>
    </div>
    <div class="pills">${people.map((p) => `<button type="button" class="pill" aria-pressed="${c.participant_ids.includes(p.id)}" data-cat-pill="${c.id}" data-pid="${p.id}">${esc(p.name)}</button>`).join("")}</div>
    ${c.participant_ids.length ? "" : '<p class="error">Niemand ausgewählt. Diese Kategorie verteilt nichts.</p>'}
  </div>`;
}

// ---------- Wer bringt es mit / Wer kocht: Gruppen statt Mitglieder ----------
// Auswahlwerte: "p:<id>" für eine Person, "g:<Gruppenname>" für eine Gruppe.
// Teilnehmer mit Gruppe erscheinen nur über ihre Gruppe, Teilnehmer ohne Gruppe einzeln.
const personKey = (p) => (p.group_name ? `g:${p.group_name}` : `p:${p.id}`);
const whoLabel = (key, people) => {
  if (key.startsWith("g:")) return key.slice(2);
  const p = people.find((x) => personKey(x) === key);
  return p ? p.name : "Nicht mehr vorhanden";
};
function whoOptions(list, selectedKey, emptyLabel) {
  const seen = new Set();
  const opts = [];
  for (const p of list) {
    const key = personKey(p);
    if (seen.has(key)) continue;
    seen.add(key);
    opts.push([key, p.group_name || p.name]);
  }
  if (selectedKey && !seen.has(selectedKey)) {
    opts.push([selectedKey, selectedKey.startsWith("g:") ? selectedKey.slice(2) : "Nicht mehr vorhanden"]);
  }
  return (emptyLabel !== null ? `<option value="">${esc(emptyLabel)}</option>` : "") +
    opts.map(([k, label]) => `<option value="${esc(k)}" ${k === selectedKey ? "selected" : ""}>${esc(label)}</option>`).join("");
}
// Schlüssel aus den Daten: Gruppe, wenn der Eintrag eine Gruppe hat (auch bei älteren Einträgen einer Person in einer Gruppe)
const wishKey = (i) => (i.group_name ? `g:${i.group_name}`
  : i.participant_id ? (i.participant_group ? `g:${i.participant_group}` : `p:${i.participant_id}`) : "");
const cookKey = (m) => (m.cook_group ? `g:${m.cook_group}`
  : m.cook_id ? (m.cook_participant_group ? `g:${m.cook_participant_group}` : `p:${m.cook_id}`) : "");
const isBring = (i) => Boolean(i.participant_id || i.group_name);
// Schlüssel in die beiden API-Felder übersetzen: nur eines ist gesetzt
function whoFields(key, personField, groupField) {
  if (key && key.startsWith("g:")) return { [personField]: "", [groupField]: key.slice(2) };
  if (key && key.startsWith("p:")) return { [personField]: key.slice(2), [groupField]: "" };
  return { [personField]: "", [groupField]: "" };
}

// ---------- Einkauf (große Liste: allgemeine Artikel und Artikel aus dem Essensplan) ----------
function shopRow(i, withOrigin = true) {
  if (editingShop === i.id) return shopEdit(i);
  const origin = withOrigin && i.meal_id
    ? `<span class="tag">aus Essen: ${esc(dayLabel(i.meal_day))} · ${esc(slotName(i.meal_slot))} · ${esc(i.meal_description)}</span>`
    : "";
  return `<li class="${i.checked ? "done" : ""}">
    <input type="checkbox" data-shop-check="${i.id}" ${i.checked ? "checked" : ""} aria-label="${esc(i.name)} erledigt">
    <span class="main">${esc(i.name)}${i.note ? ` <span class="muted">· ${esc(i.note)}</span>` : ""}${origin ? `<br>${origin}` : ""}</span>
    <span class="item-actions"><button type="button" class="btn ghost icon" data-shop-edit="${i.id}" aria-label="${esc(i.name)} bearbeiten" title="Bearbeiten">${ICON_EDIT}</button></span></li>`;
}
function shopEdit(i) {
  return `<li class="editing"><form class="row" data-shop-form="${i.id}">
    <label class="grow2">Artikel <input name="name" maxlength="150" required value="${esc(i.name)}"></label>
    <label class="narrow">Notiz / Menge <input name="note" maxlength="150" value="${esc(i.note || "")}"></label>
    <button class="btn" type="submit">Speichern</button>
    <button class="btn ghost" type="button" data-shop-cancel>Abbrechen</button>
    <button class="btn danger" type="button" data-shop-delete="${i.id}" data-name="${esc(i.name)}">Löschen</button>
  </form></li>`;
}
function wireShop(view, reload) {
  view.querySelectorAll("[data-shop-check]").forEach((c) => (c.onchange = async () => {
    await quiet(act("PATCH", "/shopping/" + c.dataset.shopCheck, { checked: c.checked }));
    reload();
  }));
  view.querySelectorAll("[data-shop-edit]").forEach((b) => (b.onclick = () => {
    editingShop = Number(b.dataset.shopEdit);
    reload();
  }));
  view.querySelectorAll("[data-shop-cancel]").forEach((b) => (b.onclick = () => {
    editingShop = null;
    reload();
  }));
  view.querySelectorAll("[data-shop-form]").forEach((f) => (f.onsubmit = async (ev) => {
    ev.preventDefault();
    const r = await quiet(act("PATCH", "/shopping/" + f.dataset.shopForm, formData(f)));
    if (r) editingShop = null;
    reload();
  }));
  view.querySelectorAll("[data-shop-delete]").forEach((b) => (b.onclick = async () => {
    if (!ask(`Artikel „${b.dataset.name}“ löschen?`)) return;
    await quiet(act("DELETE", "/shopping/" + b.dataset.shopDelete));
    editingShop = null;
    reload();
  }));
}
async function einkauf(view) {
  const items = await api("GET", "/shopping");
  view.innerHTML = `
  <section class="card">
    <h2>Einkaufsliste</h2>
    <p class="muted">Artikel aus dem Essensplan stehen hier auch, mit dem Hinweis „aus Essen“. Abhaken gilt überall.</p>
    <form class="row" id="shopForm">
      <label>Artikel <input name="name" maxlength="150" required></label>
      <label>Notiz / Menge <input name="note" maxlength="150"></label>
      <button class="btn" type="submit">Hinzufügen</button>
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

// ---------- Essen (Kalender, Einkaufsliste je Gericht) ----------
function mealCell(m) {
  const picked = m.id === selectedMeal;
  return `<div class="item ${picked ? "picked" : ""}">
    <button type="button" class="linkbtn" data-meal="${m.id}" data-allow-read aria-pressed="${picked}">${esc(m.description)}</button>
    ${m.cook_name ? `<div class="muted">Koch: ${esc(m.cook_name)}</div>` : ""}
    ${m.items.length ? `<div class="muted">${m.items.length} Einkaufsartikel</div>` : ""}
  </div>`;
}
function mealDetail(m, days, people) {
  return `
  <section class="card" aria-labelledby="mealTitle">
    <h2 id="mealTitle">${esc(m.description)} <span class="muted">· ${esc(dayLabel(m.day))} · ${esc(slotName(m.slot))}</span></h2>
    <form class="stack" id="mealEdit">
      <div class="row">
        <label class="grow2">Gericht <input name="description" maxlength="300" required value="${esc(m.description)}"></label>
        <label class="grow2">Link (https://) <input name="link" type="url" maxlength="500" value="${esc(m.link)}"></label>
      </div>
      <div class="row">
        <label class="mini">Tag ${daySelect("day", days, m.day)}</label>
        <label class="mini">Mahlzeit <select name="slot">${SLOTS.map(([k, v]) => `<option value="${k}" ${k === m.slot ? "selected" : ""}>${v}</option>`).join("")}</select></label>
        <label class="mini">Wer kocht? <select name="who">${whoOptions(people, cookKey(m), "–")}</select></label>
        <button class="btn" type="submit">Speichern</button>
        <button class="btn danger" type="button" id="mealDel">Gericht löschen</button>
      </div>
    </form>
    <h3>Einkaufsliste für dieses Gericht</h3>
    <ul class="list">${m.items.map((i) => shopRow(i, false)).join("") || '<li class="muted">Noch keine Artikel.</li>'}</ul>
    <form class="row" id="mealItem">
      <label class="grow2">Artikel <input name="name" maxlength="150" required></label>
      <label class="narrow">Notiz / Menge <input name="note" maxlength="150"></label>
      <button class="btn ghost" type="submit">Artikel hinzufügen</button>
    </form>
    <p class="muted">Die Artikel stehen auch in der Einkaufsliste, dort mit dem Hinweis „aus Essen“.</p>
  </section>`;
}
async function essen(view) {
  const days = daysOf(EVENT);
  if (!days.length) { view.innerHTML = noDatesCard(); return; }
  const [meals, people] = await Promise.all([api("GET", "/meals"), api("GET", "/participants")]);
  const sel = meals.find((m) => m.id === selectedMeal) || null;
  if (!sel) selectedMeal = null;
  view.innerHTML = `
  <section class="card">
    <h2>Gericht hinzufügen</h2>
    <form class="row" id="mealForm">
      <label class="mini">Tag ${daySelect("day", days, days[0])}</label>
      <label class="mini">Mahlzeit <select name="slot">${SLOTS.map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
      <label class="mini">Wer kocht? <select name="who">${whoOptions(people, null, "–")}</select></label>
      <label class="grow2">Gericht <input name="description" maxlength="300" required></label>
      <label class="grow2">Link (https://) <input name="link" type="url" maxlength="500"></label>
      <button class="btn" type="submit">Hinzufügen</button>
    </form>
  </section>
  <section class="card calendar-wrap" aria-label="Essensplan als Kalender">
    <h2 class="cal-title">Essensplan</h2>
    <p class="muted" style="padding:0 14px">Tage untereinander, Mahlzeiten nebeneinander. Tippe ein Gericht an, um Details, Koch und Einkaufsliste zu sehen.</p>
    <table class="cal">
      <thead><tr><th scope="col">Tag</th>${SLOTS.map(([, v]) => `<th scope="col">${v}</th>`).join("")}</tr></thead>
      <tbody>${days.map((d) => `<tr><th scope="row">${dayLabel(d)}</th>${SLOTS.map(([k]) =>
        `<td>${meals.filter((m) => m.day === d && m.slot === k).map(mealCell).join("")}</td>`).join("")}</tr>`).join("")}</tbody>
    </table>
  </section>
  ${sel ? mealDetail(sel, days, people) : ""}`;

  $("#mealForm").onsubmit = async (ev) => {
    ev.preventDefault();
    const { who, ...rest } = formData(ev.target);
    await quiet(act("POST", "/meals", { ...rest, ...whoFields(who, "cook_id", "cook_group") }));
    essen(view);
  };
  view.querySelectorAll("[data-meal]").forEach((b) => (b.onclick = () => {
    const id = Number(b.dataset.meal);
    selectedMeal = id === selectedMeal ? null : id;
    essen(view);
  }));
  if (sel) {
    $("#mealEdit").onsubmit = async (ev) => {
      ev.preventDefault();
      const { who, ...rest } = formData(ev.target);
      await quiet(act("PATCH", "/meals/" + sel.id, { ...rest, ...whoFields(who, "cook_id", "cook_group") }));
      essen(view);
    };
    $("#mealDel").onclick = async () => {
      if (!ask(`Gericht „${sel.description}“ und seine Einkaufsartikel löschen?`)) return;
      await quiet(act("DELETE", "/meals/" + sel.id));
      selectedMeal = null;
      essen(view);
    };
    $("#mealItem").onsubmit = async (ev) => {
      ev.preventDefault();
      await quiet(act("POST", `/meals/${sel.id}/items`, formData(ev.target)));
      essen(view);
    };
    wireShop(view, () => essen(view));
  }
}

// ---------- Listen (ein Unterreiter je Liste, Packliste und Wünsche) ----------
const ICON_EDIT = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';
const NO_PERSON = "– niemand (Wunsch)";
function listTabs(lists, items, people) {
  const mine = packPerson ? items.filter((i) => wishKey(i) === packPerson) : [];
  const label = packPerson ? whoLabel(packPerson, people) : "";
  const hint = !packPerson ? "Wähle eine Person oder Gruppe, um nur ihre Packliste zu sehen. Wünsche bleiben für alle sichtbar."
    : !mine.length ? `${esc(label)} steht bei keinem Eintrag. Wünsche bleiben für alle sichtbar.`
    : `${esc(label)}: ${mine.filter((i) => i.done).length} von ${mine.length} erledigt. Wünsche bleiben für alle sichtbar.`;
  return `<section class="card list-bar">
    <h2>Listen</h2>
    <div class="list-bar-row">
      <div class="subtabs" role="tablist" aria-label="Listen">
        ${lists.map((l) => `<button type="button" role="tab" class="subtab" aria-selected="${l.id === activeList}" data-list-tab="${l.id}" data-allow-read>${esc(l.name)} <span class="muted">(${items.filter((i) => i.list_id === l.id).length})</span></button>`).join("")}
        <button type="button" class="btn plus" id="listPlus" aria-expanded="${listFormOpen}" aria-label="Neue Liste anlegen" title="Neue Liste">+</button>
      </div>
      <label class="narrow">Filter: Wer bringt es mit? <select id="packPerson" data-allow-read>${whoOptions(people, packPerson, "Alle")}</select></label>
    </div>
    ${listFormOpen ? `<form class="row add-row" id="listForm">
      <label class="grow2">Name der Liste <input name="name" maxlength="80" required placeholder="z. B. Spiele"></label>
      <button class="btn" type="submit">Anlegen</button>
    </form>` : ""}
    <p class="muted">${hint} Einträge mit einer Person oder Gruppe stehen auf der Packliste und bekommen einen Haken. Ohne Angabe sind sie Wünsche.</p>
  </section>`;
}
function addForm(listId, people) {
  return `<form class="row add-row" data-add-form="${listId}">
    <label class="grow2">Text <input name="text" maxlength="200" required></label>
    <label class="narrow">Wer bringt es mit? <select name="who">${whoOptions(people, packPerson, NO_PERSON)}</select></label>
    <button class="btn" type="submit">Hinzufügen</button>
  </form>`;
}
function itemRow(i, people) {
  if (editingWish === i.id) return wishEdit(i, people);
  const bring = isBring(i);
  const check = bring ? `<input type="checkbox" data-wish-done="${i.id}" ${i.done ? "checked" : ""} aria-label="${esc(i.text)} erledigt">` : "";
  const who = bring ? `<br><span class="muted">Bringt: ${esc(i.group_name || i.participant_group || i.participant_name)}</span>` : "";
  return `<li class="${i.done ? "done" : ""}">
    ${check}
    <span class="main">${esc(i.text)}${who}</span>
    <span class="item-actions"><button type="button" class="btn ghost icon" data-wish-edit="${i.id}" aria-label="${esc(i.text)} bearbeiten" title="Bearbeiten">${ICON_EDIT}</button></span>
  </li>`;
}
function wishEdit(i, people) {
  return `<li class="editing"><form class="row" data-wish-form="${i.id}">
    <p class="muted">Ohne Person oder Gruppe bleibt es ein Wunsch. Mit Person oder Gruppe steht es auf der Packliste.</p>
    <label class="grow2">Text <input name="text" maxlength="200" required value="${esc(i.text)}"></label>
    <label class="narrow">Wer bringt es mit? <select name="who">${whoOptions(people, wishKey(i), NO_PERSON)}</select></label>
    <button class="btn" type="submit">Speichern</button>
    <button class="btn ghost" type="button" data-wish-cancel>Abbrechen</button>
    <button class="btn danger" type="button" data-wish-delete="${i.id}" data-name="${esc(i.text)}">Löschen</button>
  </form></li>`;
}
function listEditForm(l) {
  return `<form class="row" data-list-form="${l.id}">
    <label class="grow2">Name <input name="name" maxlength="80" required value="${esc(l.name)}"></label>
    <button class="btn" type="submit">Speichern</button>
    <button class="btn ghost" type="button" data-list-cancel>Abbrechen</button>
    <button class="btn danger" type="button" data-list-delete="${l.id}" data-name="${esc(l.name)}">Liste löschen</button>
  </form>`;
}
function listBlock(l, items, people) {
  const its = items.filter((i) => i.list_id === l.id);
  const bring = its.filter((i) => isBring(i)).sort((a, b) => a.done - b.done);
  const wishes = its.filter((i) => !isBring(i));
  const head = editingList === l.id ? listEditForm(l)
    : `<h2>${esc(l.name)}</h2>
      <div class="head-actions"><button type="button" class="btn ghost icon" data-list-edit="${l.id}" aria-label="${esc(l.name)} bearbeiten" title="Bearbeiten">${ICON_EDIT}</button></div>`;
  const empty = !its.length ? `<p class="muted">${packPerson ? `Keine Einträge von ${esc(whoLabel(packPerson, people))}.` : "Noch keine Einträge."}</p>` : "";
  return `<section class="card" aria-label="Liste ${esc(l.name)}">
    <div class="card-head">${head}</div>
    ${addForm(l.id, people)}
    ${empty}
  </section>
  ${bring.length ? `<section class="card" aria-label="Packliste ${esc(l.name)}">
    <h2>Packliste <span class="muted">· wer bringt was</span></h2>
    <ul class="list">${bring.map((i) => itemRow(i, people)).join("")}</ul>
  </section>` : ""}
  ${wishes.length ? `<section class="card" aria-label="Wünsche ${esc(l.name)}">
    <h2>Wünsche <span class="muted">· ohne Person oder Gruppe</span></h2>
    <ul class="list">${wishes.map((i) => itemRow(i, people)).join("")}</ul>
  </section>` : ""}`;
}
async function wuensche(view) {
  const [lists, items, people] = await Promise.all([api("GET", "/wish-lists"), api("GET", "/wishes"), api("GET", "/participants")]);
  const validKeys = new Set(people.map(personKey));
  if (packPerson && !validKeys.has(packPerson) && !packPerson.startsWith("g:")) packPerson = null;
  if (!lists.some((l) => l.id === activeList)) activeList = lists.length ? lists[0].id : null;
  const active = lists.find((l) => l.id === activeList);
  const shown = packPerson ? items.filter((i) => !isBring(i) || wishKey(i) === packPerson) : items;
  view.innerHTML = `
    ${listTabs(lists, items, people)}
    ${active ? listBlock(active, shown, people)
      : '<section class="card"><p class="muted">Noch keine Liste. Lege oben mit dem Plus die erste Liste an, zum Beispiel „Mitbringsel“ oder „Spiele“.</p></section>'}`;

  view.querySelectorAll("[data-list-tab]").forEach((b) => (b.onclick = () => {
    activeList = Number(b.dataset.listTab);
    editingList = null;
    editingWish = null;
    wuensche(view);
  }));
  $("#listPlus").onclick = () => { listFormOpen = !listFormOpen; wuensche(view); };
  const lf = $("#listForm");
  if (lf) lf.onsubmit = async (ev) => {
    ev.preventDefault();
    const data = formData(ev.target);
    const created = await quiet(act("POST", "/wish-lists", data));
    if (created) {
      listFormOpen = false;
      const nu = Array.isArray(created) ? created.find((l) => l.name === data.name.trim()) : null;
      if (nu) activeList = nu.id;
      wuensche(view);
    }
  };
  $("#packPerson").onchange = (ev) => { packPerson = ev.target.value || null; wuensche(view); };
  view.querySelectorAll("[data-add-form]").forEach((f) => (f.onsubmit = async (ev) => {
    ev.preventDefault();
    const { who, ...rest } = formData(f);
    const r = await quiet(act("POST", "/wishes", { ...rest, ...whoFields(who, "participant_id", "group_name"), list_id: Number(f.dataset.addForm) }));
    if (r) wuensche(view);
  }));
  view.querySelectorAll("[data-wish-done]").forEach((c) => (c.onchange = async () => {
    await quiet(act("PATCH", "/wishes/" + c.dataset.wishDone, { done: c.checked }));
    wuensche(view);
  }));
  view.querySelectorAll("[data-wish-edit]").forEach((b) => (b.onclick = () => {
    editingWish = Number(b.dataset.wishEdit);
    editingList = null;
    wuensche(view);
  }));
  view.querySelectorAll("[data-wish-cancel]").forEach((b) => (b.onclick = () => {
    editingWish = null;
    wuensche(view);
  }));
  view.querySelectorAll("[data-wish-form]").forEach((f) => (f.onsubmit = async (ev) => {
    ev.preventDefault();
    const { who, ...rest } = formData(f);
    const r = await quiet(act("PATCH", "/wishes/" + f.dataset.wishForm, { ...rest, ...whoFields(who, "participant_id", "group_name") }));
    if (r) { editingWish = null; wuensche(view); }
  }));
  view.querySelectorAll("[data-wish-delete]").forEach((b) => (b.onclick = async () => {
    if (!ask(`Eintrag „${b.dataset.name}“ löschen?`)) return;
    await quiet(act("DELETE", "/wishes/" + b.dataset.wishDelete));
    editingWish = null;
    wuensche(view);
  }));
  view.querySelectorAll("[data-list-edit]").forEach((b) => (b.onclick = () => {
    editingList = Number(b.dataset.listEdit);
    editingWish = null;
    wuensche(view);
  }));
  view.querySelectorAll("[data-list-cancel]").forEach((b) => (b.onclick = () => {
    editingList = null;
    wuensche(view);
  }));
  view.querySelectorAll("[data-list-form]").forEach((f) => (f.onsubmit = async (ev) => {
    ev.preventDefault();
    const r = await quiet(act("PATCH", "/wish-lists/" + f.dataset.listForm, formData(f)));
    if (r) { editingList = null; wuensche(view); }
  }));
  view.querySelectorAll("[data-list-delete]").forEach((b) => (b.onclick = async () => {
    if (!ask(`Liste „${b.dataset.name}“ mit allen Einträgen löschen?`)) return;
    await quiet(act("DELETE", "/wish-lists/" + b.dataset.listDelete));
    editingList = null;
    activeList = null;
    wuensche(view);
  }));
}

// ---------- Teilnehmer & Anwesenheit ----------
function partRow(p) {
  if (p.id !== editingPart) {
    return `<li><span class="main">${esc(p.name)}${p.group_name ? `<br><span class="muted">${esc(p.group_name)}</span>` : ""}</span>
      <button class="btn ghost" data-part-edit="${p.id}" aria-label="${esc(p.name)} bearbeiten">Bearbeiten</button>
      <button class="btn danger" data-part-del="${p.id}" aria-label="${esc(p.name)} entfernen">✕</button></li>`;
  }
  return `<li><form class="row" data-part-form="${p.id}" style="flex:1">
      <label>Name <input name="name" maxlength="80" required value="${esc(p.name)}"></label>
      <label>Gruppe (optional) <input name="group_name" maxlength="80" value="${esc(p.group_name)}"></label>
      <button class="btn" type="submit">Speichern</button>
      <button class="btn ghost" type="button" data-part-cancel>Abbrechen</button>
    </form></li>`;
}
function refreshPresenceCounts(view) {
  view.querySelectorAll("tfoot td[data-day]").forEach((td) => {
    td.textContent = view.querySelectorAll(`[data-pres-day="${td.dataset.day}"][aria-pressed="true"]`).length;
  });
}
async function anwesenheit(view) {
  const [people, presence] = await Promise.all([api("GET", "/participants"), api("GET", "/presence")]);
  const days = daysOf(EVENT);
  const here = new Set(presence.map((r) => `${r.participant_id}|${r.day}`));
  const peopleCard = `
  <section class="card">
    <h2>Teilnehmer (Personen &amp; Familien)</h2>
    <p class="muted">Diese Liste wird überall verwendet: Kosten, Essen, Wünsche und Anwesenheit. Eine Familie kann als ein Teilnehmer geführt werden.</p>
    <form class="row" id="partForm">
      <label>Name <input name="name" maxlength="80" required placeholder="z. B. Anna oder Familie Müller"></label>
      <label>Gruppe (optional) <input name="group_name" maxlength="80" placeholder="z. B. Anna &amp; Ben"></label>
      <button class="btn" type="submit">Hinzufügen</button>
    </form>
    <ul class="list" style="margin-top:12px">${people.map(partRow).join("") || '<li class="muted">Noch keine Teilnehmer.</li>'}</ul>
  </section>`;
  const calendar = `
  <section class="card calendar-wrap" aria-label="Anwesenheit als Kalender">
    <h2 class="cal-title">Anwesenheit</h2>
    <p class="muted" style="padding:0 14px">Ein Tippen auf ein Feld schaltet die Anwesenheit dieses Tages um.</p>
    <table class="cal">
      <thead><tr><th scope="col">Teilnehmer</th>${days.map((d) => `<th scope="col">${dayLabel(d)}</th>`).join("")}</tr></thead>
      <tbody>${people.map((p) => `<tr><th scope="row">${esc(p.name)}</th>${days.map((d) => {
        const on = here.has(`${p.id}|${d}`);
        return `<td><button type="button" class="dot ${on ? "on" : ""}" aria-pressed="${on}" data-pres-pid="${p.id}" data-pres-day="${d}"
          aria-label="${esc(p.name)} am ${dayLabel(d)}: ${on ? "anwesend" : "abwesend"}">${on ? "✓" : ""}</button></td>`;
      }).join("")}</tr>`).join("") || '<tr><td class="muted">Noch keine Teilnehmer.</td></tr>'}</tbody>
      <tfoot><tr><th scope="row">Anwesend</th>${days.map((d) => `<td class="count" data-day="${d}">${people.filter((p) => here.has(`${p.id}|${d}`)).length}</td>`).join("")}</tr></tfoot>
    </table>
  </section>`;
  view.innerHTML = peopleCard + (days.length ? calendar : noDatesCard());

  $("#partForm").onsubmit = async (ev) => {
    ev.preventDefault();
    await quiet(act("POST", "/participants", formData(ev.target)));
    anwesenheit(view);
  };
  view.querySelectorAll("[data-part-edit]").forEach((b) => (b.onclick = () => {
    editingPart = Number(b.dataset.partEdit);
    anwesenheit(view);
  }));
  view.querySelectorAll("[data-part-form]").forEach((f) => (f.onsubmit = async (ev) => {
    ev.preventDefault();
    await quiet(act("PATCH", "/participants/" + f.dataset.partForm, formData(f)));
    editingPart = null;
    anwesenheit(view);
  }));
  view.querySelectorAll("[data-part-cancel]").forEach((b) => (b.onclick = () => {
    editingPart = null;
    anwesenheit(view);
  }));
  view.querySelectorAll("[data-part-del]").forEach((b) => (b.onclick = async () => {
    const p = people.find((x) => x.id === Number(b.dataset.partDel));
    if (!ask(`Teilnehmer „${p.name}“ entfernen?`)) return;
    await quiet(act("DELETE", "/participants/" + p.id));
    anwesenheit(view);
  }));
  view.querySelectorAll("[data-pres-pid]").forEach((b) => (b.onclick = async () => {
    const on = b.getAttribute("aria-pressed") !== "true";
    b.disabled = true;
    try {
      await api("PUT", "/presence", { participant_id: Number(b.dataset.presPid), day: b.dataset.presDay, present: on });
      b.setAttribute("aria-pressed", String(on));
      b.classList.toggle("on", on);
      b.textContent = on ? "✓" : "";
      refreshPresenceCounts(view);
    } catch (e) {
      toast(e.message);
    } finally {
      b.disabled = false;
    }
  }));
}

// ---------- Einstellungen ----------
async function einstellungen(view) {
  const write = ROLE === "write";
  const left = Math.max(0, EVENT.days_left);
  const contact = write
    ? `<form class="row" id="contactForm">
        <label class="grow2">E-Mail für den Export vor der Löschung (optional) <input name="email" type="email" maxlength="254" autocomplete="email" value="${esc(EVENT.contact_email || "")}"></label>
        <button class="btn" type="submit">Speichern</button>
      </form>
      <p class="muted">${EVENT.has_contact_email ? "Vor der Löschung geht ein Export (JSON) an diese Adresse." : "Ohne Adresse wird die Veranstaltung ohne Export-Mail gelöscht."} Zum Entfernen das Feld leeren und speichern.</p>`
    : `<p class="muted">${EVENT.has_contact_email ? "Für den Export vor der Löschung ist eine Adresse hinterlegt." : "Es ist keine Adresse für einen Export vor der Löschung hinterlegt."}</p>`;
  view.innerHTML = `
  <section class="card">
    <h2>Name und Zeitraum</h2>
    <form class="row" id="evForm">
      <label>Name <input name="name" maxlength="120" required value="${esc(EVENT.name)}"></label>
      <label>Von <input name="date_from" type="date" value="${esc(EVENT.date_from)}"></label>
      <label>Bis <input name="date_to" type="date" value="${esc(EVENT.date_to)}"></label>
      <button class="btn" type="submit">Speichern</button>
    </form>
    <p class="muted">Der Zeitraum bestimmt die Tage in Essensplan und Anwesenheit. Beide Daten angeben oder beide leer lassen.</p>
  </section>
  <section class="card">
    <h2>Teilen</h2>
    <p class="muted">Der Bearbeiten-Link öffnet die Veranstaltung mit vollen Rechten. Der Lese-Link zeigt alles, ändert aber nichts.</p>
    <div class="stack" id="shareBox"></div>
  </section>
  <section class="card">
    <h2>Export und Import</h2>
    <h3>Export</h3>
    <p class="muted">Eine JSON-Datei mit allen Angaben dieser Veranstaltung. Sie enthält keine Zugangslinks und keine E-Mail-Adresse.</p>
    <button class="btn" type="button" id="exportBtn" data-allow-read>Als Datei exportieren</button>
    <h3>Import in diese Veranstaltung</h3>
    <p class="muted">Ersetzt <strong>alle Daten</strong> dieser Veranstaltung durch den Inhalt einer Exportdatei. Vorher ggf. exportieren, denn das lässt sich nicht rückgängig machen.
      Eine neue Veranstaltung aus einer Datei legt man auf der Startseite an.</p>
    <form class="row" id="importForm">
      <label class="grow2">Exportdatei (.json) <input name="file" type="file" accept=".json,application/json" required></label>
      <button class="btn danger" type="submit">Daten ersetzen</button>
    </form>
  </section>
  <section class="card">
    <h2>Automatische Löschung</h2>
    <p>Zuletzt aufgerufen am <strong>${fmtDE(EVENT.last_access)}</strong>. Ohne weiteren Aufruf wird die Veranstaltung am <strong>${fmtDE(EVENT.delete_on)}</strong> gelöscht (noch <strong>${left} ${left === 1 ? "Tag" : "Tage"}</strong>).</p>
    <p class="muted">Jeder Aufruf mit einem Link, auch mit dem Lese-Link, setzt die Frist auf ein Jahr zurück. Auch ein geöffneter Tab zählt als Aufruf.</p>
    ${contact}
  </section>
  <section class="card">
    <h2>Veranstaltung löschen</h2>
    <p class="muted">Löscht die Veranstaltung mit allen Daten und Zugangslinks sofort und endgültig.</p>
    <button class="btn danger" type="button" id="deleteBtn">Veranstaltung löschen</button>
  </section>`;
  renderShare($("#shareBox"));

  $("#evForm").onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      EVENT = await act("PATCH", "/event", formData(ev.target));
      setHeader();
      toast("Gespeichert");
      einstellungen(view);
    } catch (e) { /* Hinweis zeigt act() */ }
  };
  const cf = $("#contactForm");
  if (cf) cf.onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      EVENT = await act("PATCH", "/event/contact", formData(ev.target));
      toast("Gespeichert");
      einstellungen(view);
    } catch (e) { /* Hinweis zeigt act() */ }
  };
  $("#exportBtn").onclick = async () => {
    try {
      const data = await api("GET", "/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const slug = EVENT.name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "veranstaltung";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `der-plan-${slug}-${fmtDay(new Date())}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      toast(e.message);
    }
  };
  $("#importForm").onsubmit = async (ev) => {
    ev.preventDefault();
    const file = ev.target.elements.file.files[0];
    if (!file) return toast("Bitte eine Datei wählen");
    if (file.size > 5_000_000) return toast("Die Datei ist zu groß (maximal 5 MB)");
    if (!ask(`Alle Daten von „${EVENT.name}“ durch die Datei ersetzen?`)) return;
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      return toast("Die Datei ist kein gültiges JSON");
    }
    try {
      await act("POST", "/event/import", { data });
    } catch (e) {
      return; // Hinweis zeigt act()
    }
    await openEvent();
    toast("Import abgeschlossen");
  };
  $("#deleteBtn").onclick = async () => {
    if (!ask(`„${EVENT.name}“ endgültig löschen? Alle Daten und Links gehen verloren.`)) return;
    try {
      await act("DELETE", "/event");
    } catch (e) {
      return;
    }
    renderGone();
  };
}
function renderGone() {
  $("#who").textContent = "";
  $("#shareSlot").innerHTML = "";
  $("#tabs").innerHTML = "";
  $("#view").innerHTML = `<section class="card"><h2>Veranstaltung gelöscht</h2>
    <p>Die Veranstaltung und ihre Links sind entfernt. Eine neue Veranstaltung legt man auf der Startseite an oder importiert eine Exportdatei.</p></section>`;
}

// ---------- Start: Anlegen und Import (Startseite) und Veranstaltung ----------
function setHeader() {
  $("#who").textContent = EVENT.name + (ROLE === "read" ? " (nur lesen)" : "");
  $("#shareSlot").innerHTML = shareButton();
}
function renderHome() {
  $("#who").textContent = "";
  $("#shareSlot").innerHTML = "";
  $("#tabs").innerHTML = "";
  $("#view").innerHTML = `
  <div class="grid">
    <section class="card">
      <h2>Neue Veranstaltung</h2>
      <p class="muted">Die Links werden an deine E-Mail-Adresse gesendet. Sie sind der einzige Zugang zur Veranstaltung. Bitte als Lesezeichen speichern.
        Eine Veranstaltung wird automatisch gelöscht, wenn sie ein Jahr lang nicht aufgerufen wird.</p>
      <form class="stack" id="createForm">
        <label>Geheimwort <input name="secret" type="password" required autocomplete="off"></label>
        <label>Name <input name="name" maxlength="120" required placeholder="z. B. DER PLAN Silvester 2027/28"></label>
        <label>Deine E-Mail-Adresse <input name="email" type="email" maxlength="254" required autocomplete="email"></label>
        <label class="check"><input type="checkbox" name="keep_email"> <span>Adresse speichern: Vor der automatischen Löschung bekomme ich einen Export per E-Mail. Ohne Haken wird die Adresse nach dem Versand nicht gespeichert.</span></label>
        <label>Von <input name="date_from" type="date"></label>
        <label>Bis <input name="date_to" type="date"></label>
        <label>Teilnehmer und Listen übernehmen aus (optional, Link einer bestehenden Veranstaltung) <input name="copy_token" autocomplete="off"></label>
        <button class="btn" type="submit">Anlegen und Links per E-Mail senden</button>
      </form>
    </section>
    <section class="card">
      <h2>Aus Exportdatei importieren</h2>
      <p class="muted">Lädt eine zuvor exportierte JSON-Datei hoch und legt daraus eine neue Veranstaltung an. Die Links gehen wie beim Anlegen an deine E-Mail-Adresse.</p>
      <form class="stack" id="importForm">
        <label>Geheimwort <input name="secret" type="password" required autocomplete="off"></label>
        <label>Deine E-Mail-Adresse <input name="email" type="email" maxlength="254" required autocomplete="email"></label>
        <label class="check"><input type="checkbox" name="keep_email"> <span>Adresse speichern: Vor der automatischen Löschung bekomme ich einen Export per E-Mail. Ohne Haken wird die Adresse nach dem Versand nicht gespeichert.</span></label>
        <label>Exportdatei (.json) <input name="file" type="file" accept=".json,application/json" required></label>
        <button class="btn" type="submit">Importieren und Links per E-Mail senden</button>
      </form>
    </section>
  </div>`;

  const sent = (form, message) => {
    form.innerHTML = `<p>${esc(message)} Öffne den Link aus der E-Mail. Er enthält den Schreib-Link und den Lese-Link.</p>`;
  };
  $("#createForm").onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      const data = await api("POST", "/events", formData(ev.target));
      sent(ev.target, data.message);
    } catch (err) {
      toast(err.message);
    }
  };
  $("#importForm").onsubmit = async (ev) => {
    ev.preventDefault();
    const f = ev.target;
    const file = f.elements.file.files[0];
    if (!file) return toast("Bitte eine Datei wählen");
    if (file.size > 5_000_000) return toast("Die Datei ist zu groß (maximal 5 MB)");
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      return toast("Die Datei ist kein gültiges JSON");
    }
    try {
      const res = await api("POST", "/import", { secret: f.elements.secret.value, email: f.elements.email.value, keep_email: f.elements.keep_email.checked, data });
      sent(f, res.message);
    } catch (err) {
      toast(err.message);
    }
  };
}
function renderInvalid(message) {
  $("#who").textContent = "";
  $("#shareSlot").innerHTML = "";
  $("#tabs").innerHTML = "";
  $("#view").innerHTML = `<section class="card"><h2>Zugang nicht möglich</h2>
    <p>${esc(message)}</p>
    <p class="muted">Öffne den Link aus deiner E-Mail vollständig, inklusive der Zeichen nach „?t=“.</p></section>`;
}
async function openEvent() {
  EVENT = await api("GET", "/event");
  ROLE = EVENT.role;
  setHeader();
  await show(current);
}
async function start() {
  $("#tabs").onclick = (ev) => {
    const b = ev.target.closest("[data-tab]");
    if (b) show(b.dataset.tab);
  };
  if (!TOKEN) return renderHome();
  try {
    await openEvent();
  } catch (e) {
    renderInvalid(e.message);
    return;
  }
  document.addEventListener("click", onDocClick);
  setInterval(refreshIfIdle, 20000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshIfIdle(); });
  window.addEventListener("focus", refreshIfIdle);
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
start();
