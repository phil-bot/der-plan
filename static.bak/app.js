"use strict";
const REPO_URL = "https://github.com/phil-bot/der-plan";
// Der Zugang ist der Magic-Link (.../<Code>) in der Adresszeile. Er bleibt dort stehen.
// Es gibt keine Liste und keine Übersicht von Veranstaltungen, auch nicht im Browser.
// Beide Formen gelten: .../<Code> (neu) und .../?t=<Code> (bisher)
const PATH_CODE = (location.pathname.match(/\/([A-Za-z0-9_-]{20,})$/) || [])[1];
const TOKEN = new URLSearchParams(location.search).get("t") || PATH_CODE || "";
const BASE_PATH = PATH_CODE
  ? location.pathname.slice(0, -PATH_CODE.length)
  : location.pathname;
let ROLE = "";
let EVENT = null;
let current = "kosten";
let editingRecipe = null; // null, "new" oder Rezept-ID
let editingWish = null; // Wunsch im Bearbeiten-Modus
let editingPart = null; // Teilnehmer im Bearbeiten-Modus
let catFormOpen = false; // Formular "Neue Kategorie" offen
let listFormOpen = false; // Formular "Neue Liste" offen
let editingList = null; // Liste im Umbenennen-Modus
let activeList = null; // gewählte Liste (Unterreiter)
let editingShop = null; // Artikel im Bearbeiten-Modus (Einkauf und Essen)
let packPerson = null; // Filter "Wer bringt es mit?": "p:<id>" oder "g:<Gruppe>"

const TABS = [
  ["kosten", "Kosten"],
  ["einkauf", "Einkauf"],
  ["essen", "Essen"],
  ["wuensche", "Listen"],
  ["anwesenheit", "Teilnehmer & Anwesenheit"],
  ["zimmer", "Zimmeraufteilung"],
  ["fahrten", "Fahrgemeinschaften"],
  ["einstellungen", "Einstellungen"],
];
const SLOTS = [
  ["morgens", "Morgens"],
  ["mittags", "Mittags"],
  ["kuchen", "Kuchen"],
  ["abends", "Abends"],
];
const MODES = [
  ["none", "Alle Ausgewählten teilen gleich"],
  ["presence_days", "Nach Anwesenheitstagen"],
];
const slotName = (k) => (SLOTS.find(([v]) => v === k) || [k, k])[1];
const modeName = (k) => (MODES.find(([v]) => v === k) || [k, k])[1];

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const eur = (cents) =>
  (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const ask = (msg) => window.confirm(msg);

// Icons (Pfade im 24er-Raster). Jeder Icon-Button bekommt aria-label und title.
const ICONS = {
  bed: "M7 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm12-6h-8v7H3V5H1v15h2v-3h18v3h2v-9a4 4 0 0 0-4-4z",
  car: "M19 6c-.2-.6-.8-1-1.4-1H6.4c-.7 0-1.2.4-1.4 1l-2 6v8h3v-2h12v2h3v-8l-2-6zM6.5 15a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm11 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM5 10l1.5-3.5h11L19 10H5z",
  edit: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z",
  trash:
    "M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z",
  save: "M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
  add: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z",
  close:
    "M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
  euro: "M15 18.5c-2.51 0-4.68-1.42-5.76-3.5H15l1-2H8.58c-.05-.33-.08-.66-.08-1s.03-.67.08-1H15l1-2H9.24C10.32 6.92 12.5 5.5 15 5.5c1.61 0 3.09.59 4.23 1.57L21 5.3C19.41 3.87 17.3 3 15 3c-3.92 0-7.24 2.51-8.48 6H3l-1 2h4.06c-.04.33-.06.66-.06 1s.02.67.06 1H3l-1 2h4.52c1.24 3.49 4.56 6 8.48 6 2.31 0 4.41-.87 6-2.3l-1.78-1.77c-1.13.98-2.6 1.57-4.22 1.57z",
  cart: "M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96 0 1.1.9 2 2 2h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49c.08-.14.12-.31.12-.48 0-.55-.45-1-1-1H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z",
  meal: "M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z",
  list: "M4 10.5c-.83 0-1.5.67-1.5 1.5s.67 1.5 1.5 1.5 1.5-.67 1.5-1.5-.67-1.5-1.5-1.5zm0-6c-.83 0-1.5.67-1.5 1.5S3.17 7.5 4 7.5 5.5 6.83 5.5 6 4.83 4.5 4 4.5zm0 12c-.83 0-1.5.68-1.5 1.5s.68 1.5 1.5 1.5 1.5-.68 1.5-1.5-.67-1.5-1.5-1.5zM7 19h14v-2H7v2zm0-6h14v-2H7v2zm0-8v2h14V5H7z",
  people:
    "M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z",
  settings:
    "M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z",
  share:
    "M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z",
  upload: "M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z",
  copy: "M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z",
  refresh:
    "M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z",
};
const icon = (kind) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="${ICONS[kind]}"/></svg>`;
const ibtn = (kind, label, { type = "button", cls = "", attrs = "" } = {}) =>
  `<button type="${type}" class="btn icon ${cls}" ${attrs} aria-label="${esc(label)}" title="${esc(label)}">${icon(kind)}</button>`;

// Eigenes Upload-Feld: sieht aus wie die Buttons, der echte Datei-Input bleibt unsichtbar
function filePicker(text = "Datei wählen (.json)") {
  return `<div class="filepick"><button type="button" class="btn ghost" data-pick data-text="${esc(text)}">${icon("upload")}<span>${esc(text)}</span></button><input type="file" name="file" accept=".json,application/json" hidden></div>`;
}
function wireFilePickers() {
  document.querySelectorAll("[data-pick]").forEach((btn) => {
    const input = btn.parentElement.querySelector("input[type=file]");
    const label = btn.querySelector("span");
    btn.onclick = () => input.click();
    input.onchange = () => {
      const f = input.files[0];
      label.textContent = f ? f.name : btn.dataset.text;
      btn.classList.toggle("has-file", !!f);
    };
  });
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.h);
  toast.h = setTimeout(() => (t.hidden = true), 2800);
}
async function api(method, path, body) {
  const res = await fetch("/api" + path, {
    method,
    headers: {
      Authorization: "Bearer " + TOKEN,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Fehler " + res.status);
  return data;
}
async function act(method, path, body) {
  try {
    return await api(method, path, body);
  } catch (e) {
    toast(e.message);
    throw e;
  }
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
  while (d <= end && out.length < 62) {
    out.push(fmtDay(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}
function dayLabel(iso) {
  return new Date(iso + "T00:00").toLocaleDateString("de-DE", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  });
}
function daySelect(name, days, selected) {
  // Ein Tag außerhalb des Zeitraums bleibt auswählbar, damit er beim Speichern nicht still verrutscht
  const list =
    selected && !days.includes(selected) ? [...days, selected].sort() : days;
  return `<select name="${name}">${list.map((d) => `<option value="${d}" ${d === selected ? "selected" : ""}>${dayLabel(d)}</option>`).join("")}</select>`;
}
function participantOptions(list, selected, emptyLabel) {
  return (
    (emptyLabel !== null
      ? `<option value="">${esc(emptyLabel)}</option>`
      : "") +
    list
      .map(
        (p) =>
          `<option value="${p.id}" ${p.id === selected ? "selected" : ""}>${esc(p.name)}${p.group_name ? ` (${esc(p.group_name)})` : ""}</option>`,
      )
      .join("")
  );
}
function noDatesCard() {
  return `<section class="card"><h2>Zeitraum fehlt</h2>
    <p>Diese Ansicht braucht den Zeitraum der Veranstaltung. Lege ihn unter Einstellungen fest.</p>
    <button class="btn" type="button" data-goto="einstellungen" data-allow-read>Zu den Einstellungen</button></section>`;
}

// ---------- Tabs und Ansicht ----------
const TAB_ICONS = {
  kosten: "euro",
  einkauf: "cart",
  essen: "meal",
  wuensche: "list",
  anwesenheit: "people",
  einstellungen: "settings",
  zimmer: "bed",
  fahrten: "car",
};
// Text bleibt im Dokument (für Screenreader); bei schmalem Display blendet das CSS ihn aus und zeigt nur das Icon.
function renderTabs() {
  $("#tabs").innerHTML = TABS.map(
    ([k, label]) =>
      `<button role="tab" data-tab="${k}" aria-selected="${k === current}" title="${esc(label)}">${icon(TAB_ICONS[k])}<span class="tab-label">${esc(label)}</span></button>`,
  ).join("");
}
// ---------- Ansichten neu laden (automatische Aktualisierung) ----------
const RENDERERS = {
  kosten,
  einkauf,
  essen,
  wuensche,
  anwesenheit,
  einstellungen,
  zimmer,
  fahrten,
};
async function renderView(view) {
  await RENDERERS[current](view);
  view
    .querySelectorAll("[data-goto]")
    .forEach((b) => (b.onclick = () => show(b.dataset.goto)));
  if (ROLE === "read") {
    // Nur-Lesen: alles deaktivieren, außer ausdrücklich erlaubten Bedienelementen
    view
      .querySelectorAll(
        "input:not([data-allow-read]), select:not([data-allow-read]), textarea:not([data-allow-read]), button:not([data-allow-read]):not([data-goto]):not([data-meal])",
      )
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
      const def =
        [...el.options].find((o) => o.defaultSelected) || el.options[0];
      return el.value !== (def ? def.value : "");
    }
    if (el.type === "checkbox" || el.type === "radio")
      return el.checked !== el.defaultChecked;
    if (el.type === "file") return el.files.length > 0;
    return el.value !== el.defaultValue;
  });
}
let refreshing = false;
// Nur dort, wo es Haken gibt: neu laden, sobald jemand etwas geändert hat
const LIVE_TABS = ["einkauf", "wuensche"];
let seenRevision = null;
async function checkRevision() {
  if (!EVENT || document.hidden || !LIVE_TABS.includes(current)) {
    seenRevision = null; // beim nächsten Mal sicherheitshalber neu laden
    return;
  }
  try {
    const { revision } = await api("GET", "/revision");
    if (revision !== seenRevision && (await refreshIfIdle()))
      seenRevision = revision;
  } catch {
    // Verbindung weg: beim nächsten Takt erneut versuchen
  }
}
async function refreshIfIdle() {
  if (current === "einstellungen") return; // Neuladen würde die gewählte Importdatei verwerfen
  if (current === "essen" && editingRecipe !== null) return;
  const view = $("#view");
  if (!EVENT || refreshing || document.hidden || !RENDERERS[current]) return;
  if (
    document.querySelector("dialog[open]") ||
    view.querySelector("details[open]")
  )
    return;
  const focused = document.activeElement;
  if (
    focused &&
    view.contains(focused) &&
    ["INPUT", "SELECT", "TEXTAREA"].includes(focused.tagName) &&
    focused.type !== "checkbox"
  )
    return;
  if (hasUnsavedInput(view)) return; // nie etwas ersetzen, das gerade getippt wird
  refreshing = true;
  const y = window.scrollY;
  try {
    await renderView(view);
    window.scrollTo(0, y);
    return true;
  } catch {
    // Verbindung weg oder Sitzung beendet: die nächste Aktion zeigt den Fehler
  } finally {
    refreshing = false;
  }
}

// ---------- Teilen ----------
function currentLink() {
  return `${location.origin}${BASE_PATH}${encodeURIComponent(TOKEN)}`;
}
function shareButton() {
  return ibtn("share", "Teilen", {
    cls: "ghost",
    attrs: "data-share-open data-allow-read",
  });
}
async function copyText(text, input) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* weiter mit dem Ausweichweg */
  }
  input.focus();
  input.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  }
}
function linkBlock(title, url, note, extra = "") {
  const native =
    typeof navigator.share === "function"
      ? ibtn("share", "Teilen …", {
          cls: "ghost",
          attrs: "data-native data-allow-read",
        })
      : "";
  return `<div class="share-link stack" data-title="${esc(title)}">
    <span class="lbl">${esc(title)}</span>
    <div class="link-row"><input type="text" readonly value="${esc(url)}" aria-label="${esc(title)}" data-allow-read>${ibtn("copy", "Kopieren", { attrs: "data-copy data-allow-read" })}${native}${extra}</div>
    <p class="muted">${esc(note)}</p>
  </div>`;
}
// Beide Links untereinander: im Teilen-Dialog der Kopfzeile und in den Einstellungen (ohne Popup)
function shareHtml() {
  const write = ROLE === "write";
  const readUrl = write ? EVENT.read_url : currentLink();
  const newBtn = write
    ? ibtn(
        "refresh",
        readUrl ? "Neuen Lese-Link erstellen" : "Lese-Link erstellen",
        { cls: "ghost", attrs: "data-new-read" },
      )
    : "";
  const parts = [];
  if (write)
    parts.push(
      linkBlock(
        "Bearbeiten-Link",
        currentLink(),
        "Volle Rechte. Nur an Mitplanende weitergeben.",
      ),
    );
  if (readUrl)
    parts.push(
      linkBlock(
        "Lese-Link",
        readUrl,
        write
          ? "Nur ansehen. Ein neuer Link macht den alten ungültig."
          : "Nur ansehen.",
        newBtn,
      ),
    );
  else
    parts.push(
      `<div class="share-link stack"><span class="lbl">Lese-Link</span><div class="link-row"><p class="muted grow">Älterer Lese-Link, nicht mehr anzeigbar. Erstelle einen neuen.</p>${newBtn}</div></div>`,
    );
  return parts.join("");
}
function renderShare(container) {
  container.innerHTML = shareHtml();
  container.querySelectorAll(".share-link").forEach((box) => {
    const input = box.querySelector("input");
    if (!input) return;
    input.addEventListener("focus", () => input.select());
    box.querySelector("[data-copy]").onclick = async () => {
      const ok = await copyText(input.value, input);
      toast(
        ok
          ? "Link kopiert"
          : "Kopieren ging nicht. Der Link ist markiert, bitte selbst kopieren.",
      );
    };
    const native = box.querySelector("[data-native]");
    if (native)
      native.onclick = () =>
        navigator
          .share({ title: EVENT ? EVENT.name : "DER PLAN", url: input.value })
          .catch(() => {});
  });
  const nb = container.querySelector("[data-new-read]");
  if (nb)
    nb.onclick = async () => {
      if (
        EVENT.read_url &&
        !ask(
          "Ein neuer Lese-Link macht den bisherigen Lese-Link ungültig. Fortfahren?",
        )
      )
        return;
      const r = await quiet(act("POST", "/event/share-link"));
      if (!r) return;
      EVENT.read_url = r.url;
      renderShare(container);
    };
}
async function openShareDialog() {
  if (ROLE === "write") {
    // aktuellen Lese-Link holen, falls ihn jemand anderes inzwischen erneuert hat
    const fresh = await quiet(api("GET", "/event"));
    if (fresh) EVENT = fresh;
  }
  const dlg = document.createElement("dialog");
  dlg.className = "share-dialog";
  dlg.innerHTML = `<form method="dialog" class="stack">
    <div class="card-head dialog-head"><h2>Teilen</h2>${ibtn("close", "Schließen", { type: "submit", cls: "ghost" })}</div>
    <div class="stack" data-share-body></div>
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
    opts.push([
      selectedKey,
      selectedKey.startsWith("g:")
        ? selectedKey.slice(2)
        : "Nicht mehr vorhanden",
    ]);
  }
  return (
    (emptyLabel !== null
      ? `<option value="">${esc(emptyLabel)}</option>`
      : "") +
    opts
      .map(
        ([k, label]) =>
          `<option value="${esc(k)}" ${k === selectedKey ? "selected" : ""}>${esc(label)}</option>`,
      )
      .join("")
  );
}
// Schlüssel aus den Daten: Gruppe, wenn der Eintrag eine Gruppe hat (auch bei älteren Einträgen einer Person in einer Gruppe)
const wishKey = (i) =>
  i.group_name
    ? `g:${i.group_name}`
    : i.participant_id
      ? i.participant_group
        ? `g:${i.participant_group}`
        : `p:${i.participant_id}`
      : "";
const cookKey = (m) =>
  m.cook_group
    ? `g:${m.cook_group}`
    : m.cook_id
      ? m.cook_participant_group
        ? `g:${m.cook_participant_group}`
        : `p:${m.cook_id}`
      : "";
const isBring = (i) => Boolean(i.participant_id || i.group_name);
// Schlüssel in die beiden API-Felder übersetzen: nur eines ist gesetzt
function whoFields(key, personField, groupField) {
  if (key && key.startsWith("g:"))
    return { [personField]: "", [groupField]: key.slice(2) };
  if (key && key.startsWith("p:"))
    return { [personField]: key.slice(2), [groupField]: "" };
  return { [personField]: "", [groupField]: "" };
}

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
      <div class="row end">
        ${r.id ? '<button type="button" class="btn danger" id="recipeDel">Löschen</button>' : ""}
        <button type="button" class="btn ghost" id="recipeCancel">Abbrechen</button>
        <button type="submit" class="btn">Speichern</button>
      </div>
    </form>`
    : `<button type="button" class="btn" id="recipeNew">Neues Rezept</button>`;
  return `<section class="card">
    <h2>Rezepte</h2>
    <ul class="list">${recipes.map((x) => `<li><span class="main">${esc(x.name)} <span class="muted">· für ${fmtNum(x.persons)} Personen · ${x.items.length} Zutaten</span></span><button type="button" class="btn ghost icon" data-recipe="${x.id}" aria-label="${esc(x.name)} bearbeiten" title="Bearbeiten">${icon("edit")}</button></li>`).join("") || '<li class="muted">Noch keine Rezepte.</li>'}</ul>
    ${form}
  </section>`;
}
function wireRecipes(view, recipes) {
  const open = (v) => {
    editingRecipe = v;
    essen(view);
  };
  view
    .querySelectorAll("[data-recipe]")
    .forEach((b) => (b.onclick = () => open(Number(b.dataset.recipe))));
  if ($("#recipeNew")) $("#recipeNew").onclick = () => open("new");
  const form = $("#recipeForm");
  if (!form) return;
  const wireDel = () =>
    form
      .querySelectorAll("[data-ing-del]")
      .forEach((b) => (b.onclick = () => b.closest("[data-ing]").remove()));
  wireDel();
  $("#ingAdd").onclick = () => {
    $("#ingredients").insertAdjacentHTML("beforeend", ingredientInputs());
    wireDel();
  };
  $("#recipeCancel").onclick = () => open(null);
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
    <p class="muted" style="padding:0 14px">Tippe auf + für ein neues Gericht oder auf ein Gericht, um es zu ändern.</p>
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
// ---------- Teilnehmer & Anwesenheit ----------
function partRow(p) {
  if (p.id !== editingPart) {
    return `<li><span class="main">${esc(p.name)}${p.factor !== 1 ? ` <span class="muted">${factorText(p.factor)}</span>` : ""}${p.group_name ? `<br><span class="muted">${esc(p.group_name)}</span>` : ""}</span>
      <button class="btn ghost icon" data-part-edit="${p.id}" aria-label="${esc(p.name)} bearbeiten" title="Bearbeiten">${icon("edit")}</button></li>`;
  }
  return `<li><form class="row" data-part-form="${p.id}" style="flex:1">
      <label class="grow2">Name <input name="name" maxlength="80" required value="${esc(p.name)}"></label>
      <label class="grow2">Gruppe (optional) <input name="group_name" maxlength="80" value="${esc(p.group_name)}"></label>
      ${factorField(p.factor)}
      <button class="btn danger icon" data-part-del="${p.id}" aria-label="${esc(p.name)} entfernen" title="Entfernen">${icon("trash")}</button>
      ${ibtn("save", "Speichern", { type: "submit" })}
    </form></li>`;
}
async function anwesenheit(view) {
  const [people, presence] = await Promise.all([
    api("GET", "/participants"),
    api("GET", "/presence"),
  ]);
  const days = daysOf(EVENT);
  const here = new Set(presence.map((r) => `${r.participant_id}|${r.day}`));
  const times = new Map(presence.map((r) => [`${r.participant_id}|${r.day}`, [r.time_from, r.time_to]]));
  const firstLast = (pid) => {
    const own = days.filter((d) => here.has(`${pid}|${d}`));
    return [own[0], own[own.length - 1]];
  };
  const timeChips = (p, d) => {
    const [first, last] = firstLast(p.id);
    const t = times.get(`${p.id}|${d}`) || [];
    return [[d === first, 0, "an", "Ankunft"], [d === last, 1, "ab", "Abreise"]]
      .filter(([show]) => show)
      .map(([, i, short, long]) => `<button type="button" class="time-chip" data-time="${i}" data-pid="${p.id}" data-day="${d}" aria-label="${long} ${esc(p.name)} am ${dayLabel(d)}">${short} ${esc(t[i] || "–:–")}</button>`)
      .join("");
  };
  const peopleCard = `
  <section class="card">
    <h2>Teilnehmer (Personen &amp; Familien)</h2>
    <p class="muted">Diese Liste wird überall verwendet: Kosten, Essen, Wünsche und Anwesenheit. Eine Familie kann als ein Teilnehmer geführt werden. Faktor/Personen zählt bei Kosten und Mengen (z. B. Kind 0,5, Familie 2,5). Für Betten und Autoplätze wird aufgerundet.</p>
    <form class="row nowrap" id="partForm">
      <label class="grow2">Name <input name="name" maxlength="80" required placeholder="z. B. Anna oder Familie Müller"></label>
      <label class="grow2">Gruppe (optional) <input name="group_name" maxlength="80" placeholder="z. B. Anna &amp; Ben"></label>
      ${factorField(1)}
      ${ibtn("add", "Hinzufügen", { type: "submit" })}
    </form>
    <ul class="list" style="margin-top:12px">${people.map(partRow).join("") || '<li class="muted">Noch keine Teilnehmer.</li>'}</ul>
  </section>`;
  const calendar = `
  <section class="card calendar-wrap" aria-label="Anwesenheit als Kalender">
    <h2 class="cal-title">Anwesenheit</h2>
    <p class="muted" style="padding:0 14px">Ein Tippen auf ein Feld schaltet die Anwesenheit um. „an“ und „ab“ tragen die Uhrzeit für Ankunft und Abreise ein.</p>
    <div class="cal-scroll"><table class="cal">
      <thead><tr><th scope="col">Teilnehmer</th>${days.map((d) => `<th scope="col">${dayLabel(d)}</th>`).join("")}</tr></thead>
      <tbody>${
        people
          .map(
            (p) =>
              `<tr><th scope="row">${esc(p.name)}</th>${days
                .map((d) => {
                  const on = here.has(`${p.id}|${d}`);
                  return `<td><button type="button" class="dot ${on ? "on" : ""}" aria-pressed="${on}" data-pres-pid="${p.id}" ${p.factor ? "" : "data-zero"} data-pres-day="${d}"
          aria-label="${esc(p.name)} am ${dayLabel(d)}: ${on ? "anwesend" : "abwesend"}">${on ? "✓" : ""}</button>${timeChips(p, d)}</td>`;
                })
                .join("")}</tr>`,
          )
          .join("") || '<tr><td class="muted">Noch keine Teilnehmer.</td></tr>'
      }</tbody>
      <tfoot><tr><th scope="row">Anwesend</th>${days.map((d) => `<td class="count" data-day="${d}">${people.filter((p) => p.factor && here.has(`${p.id}|${d}`)).length}</td>`).join("")}</tr></tfoot>
    </table></div>
  </section>`;
  view.innerHTML = peopleCard + (days.length ? calendar : noDatesCard());

  view.querySelectorAll("[data-time]").forEach((b) => (b.onclick = () => {
    const { pid, day } = b.dataset;
    const i = Number(b.dataset.time);
    const value = [...(times.get(`${pid}|${day}`) || ["", ""])];
    const dlg = document.createElement("dialog");
    dlg.innerHTML = `<form method="dialog" class="row">
      <label>${i ? "Abreise" : "Ankunft"}, ${dayLabel(day)} <input type="time" name="t" value="${esc(value[i] || "")}"></label>
      <button class="btn" value="save">Speichern</button>
      <button class="btn ghost" value="" formnovalidate>Abbrechen</button>
    </form>`;
    document.body.append(dlg);
    dlg.onclose = async () => {
      const ok = dlg.returnValue === "save";
      value[i] = dlg.querySelector("input").value;
      dlg.remove();
      if (!ok) return;
      await quiet(act("PUT", "/presence", { participant_id: pid, day, present: true, time_from: value[0], time_to: value[1] }));
      anwesenheit(view);
    };
    dlg.showModal();
  }));

  $("#partForm").onsubmit = async (ev) => {
    ev.preventDefault();
    await quiet(act("POST", "/participants", formData(ev.target)));
    anwesenheit(view);
  };
  view.querySelectorAll("[data-part-edit]").forEach(
    (b) =>
      (b.onclick = () => {
        editingPart = Number(b.dataset.partEdit);
        anwesenheit(view);
      }),
  );
  view.querySelectorAll("[data-part-form]").forEach(
    (f) =>
      (f.onsubmit = async (ev) => {
        ev.preventDefault();
        await quiet(
          act("PATCH", "/participants/" + f.dataset.partForm, formData(f)),
        );
        editingPart = null;
        anwesenheit(view);
      }),
  );
  view.querySelectorAll("[data-part-cancel]").forEach(
    (b) =>
      (b.onclick = () => {
        editingPart = null;
        anwesenheit(view);
      }),
  );
  view.querySelectorAll("[data-part-del]").forEach(
    (b) =>
      (b.onclick = async () => {
        const p = people.find((x) => x.id === Number(b.dataset.partDel));
        if (!ask(`Teilnehmer „${p.name}“ entfernen?`)) return;
        await quiet(act("DELETE", "/participants/" + p.id));
        anwesenheit(view);
      }),
  );
  view.querySelectorAll("[data-pres-pid]").forEach(
    (b) =>
      (b.onclick = async () => {
        const on = b.getAttribute("aria-pressed") !== "true";
        b.disabled = true;
        try {
          await api("PUT", "/presence", {
            participant_id: Number(b.dataset.presPid),
            day: b.dataset.presDay,
            present: on,
          });
          await anwesenheit(view);
        } catch (e) {
          toast(e.message);
        } finally {
          b.disabled = false;
        }
      }),
  );
}

// ---------- Zimmer und Fahrten ----------
const places = (p) => Math.ceil(p.factor - 1e-9);
const field = (label, name, value, attrs = "") =>
  `<label>${label} <input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const choice = (label, name, value, options) =>
  `<label>${label} <select name="${name}">${options.map(([k, v]) => `<option value="${k}" ${k === value ? "selected" : ""}>${v}</option>`).join("")}</select></label>`;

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
  const form = (item, extra = "") =>
    `<form class="row" data-item="${item.id || ""}">${cfg.fields(item, people)}${extra}${ibtn("save", "Speichern", { type: "submit" })}</form>`;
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
        open.map((p) => `<button type="button" class="pill" data-add="${item.id}" data-pid="${p.id}">${esc(p.name)} (${rest(p, item)} offen)</button>`).join("") || '<span class="muted">Alle sind verplant.</span>'
      }${ibtn("close", "Auswahl schließen", { cls: "ghost", attrs: 'data-pick-slot=""' })}</div>` : ""}
    </section>`;
  };
  view.innerHTML = `<div class="plan">
    <section class="card"><h2>${cfg.add}</h2>${form(cfg.empty)}${cfg.summary(people, items, assigned)}</section>
    ${items.map(card).join("")}</div>`;

  const send = async (method, path, body) => {
    const ok = await quiet(act(method, path, body));
    if (ok && !path.endsWith("/members")) editingPlan = null;
    planView(view, cfg);
  };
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
      field("Freie Plätze für Mitfahrer", "seats", r.seats, 'type="number" min="0" max="60" required'),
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

// ---------- Einstellungen ----------
async function einstellungen(view) {
  const write = ROLE === "write";
  const contact = write
    ? `<form class="row" id="contactForm">
        <label class="grow2">E-Mail für den Export vor der Löschung (optional) <input name="email" type="email" maxlength="254" autocomplete="email" value="${esc(EVENT.contact_email || "")}"></label>
        ${ibtn("save", "Speichern", { type: "submit" })}
      </form>
      <p class="muted">${EVENT.has_contact_email ? "Vor der Löschung geht ein Export an diese Adresse." : "Ohne Adresse wird ohne Export gelöscht."}</p>`
    : `<p class="muted">${EVENT.has_contact_email ? "Vor der Löschung geht ein Export an die hinterlegte Adresse." : "Ohne Adresse wird ohne Export gelöscht."}</p>`;
  view.innerHTML = `
  <section class="card">
    <h2>Name und Zeitraum</h2>
    <form class="row ev-form" id="evForm">
      <label class="name">Name <input name="name" maxlength="120" required value="${esc(EVENT.name)}"></label>
      <label class="date">Von <input name="date_from" type="date" value="${esc(EVENT.date_from)}"></label>
      <label class="date">Bis <input name="date_to" type="date" value="${esc(EVENT.date_to)}"></label>
      ${ibtn("save", "Speichern", { type: "submit" })}
    </form>
    <p class="muted">Der Zeitraum bestimmt die Tage in Essensplan und Anwesenheit. Beide Daten angeben oder beide leer lassen.</p>
  </section>
  <section class="card">
    <h2>Darstellung</h2>
    <label>Farbschema (nur in diesem Browser) <select id="palette" data-allow-read>${PALETTES.map(([k, l]) => `<option value="${k}" ${k === (document.documentElement.dataset.palette || "") ? "selected" : ""}>${l}</option>`).join("")}</select></label>
  </section>
  <section class="card">
    <h2>Teilen</h2>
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
    <form class="row nowrap-file" id="importForm">
      ${filePicker("Exportdatei wählen (.json)")}
      <button class="btn danger" type="submit">Daten ersetzen</button>
    </form>
  </section>
  <section class="card">
    <h2>Löschung</h2>
    <p>Automatische Löschung am <strong>${fmtDE(EVENT.delete_on)}</strong></p>
    ${contact}
    <div class="row sep">
      <button class="btn danger" type="button" id="deleteBtn">${icon("trash")}Jetzt endgültig löschen</button>
    </div>
  </section>`;
  renderShare($("#shareBox"));
  $("#palette").onchange = (ev) => setPalette(ev.target.value);
  wireFilePickers();

  $("#evForm").onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      EVENT = await act("PATCH", "/event", formData(ev.target));
      setHeader();
      toast("Gespeichert");
      einstellungen(view);
    } catch (e) {
      /* Hinweis zeigt act() */
    }
  };
  const cf = $("#contactForm");
  if (cf)
    cf.onsubmit = async (ev) => {
      ev.preventDefault();
      try {
        EVENT = await act("PATCH", "/event/contact", formData(ev.target));
        toast("Gespeichert");
        einstellungen(view);
      } catch (e) {
        /* Hinweis zeigt act() */
      }
    };
  $("#exportBtn").onclick = async () => {
    try {
      const data = await api("GET", "/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const slug =
        EVENT.name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") ||
        "veranstaltung";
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
    if (file.size > 5_000_000)
      return toast("Die Datei ist zu groß (maximal 5 MB)");
    if (!ask(`Alle Daten von „${EVENT.name}“ durch die Datei ersetzen?`))
      return;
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
    if (
      !ask(
        `„${EVENT.name}“ endgültig löschen? Alle Daten und Links gehen verloren.`,
      )
    )
      return;
    try {
      await act("DELETE", "/event");
    } catch (e) {
      return;
    }
    renderGone();
  };
}
function renderGone() {
  $("#who").textContent = "DER PLAN";
  $("#shareSlot").innerHTML = "";
  $("#tabs").innerHTML = "";
  $("#view").innerHTML = `<section class="card"><h2>Veranstaltung gelöscht</h2>
    <p>Die Veranstaltung und ihre Links sind entfernt. Eine neue Veranstaltung legt man auf der Startseite an oder importiert eine Exportdatei.</p></section>`;
}

// ---------- Start: Anlegen und Import (Startseite) und Veranstaltung ----------
function setHeader() {
  $("#who").textContent = EVENT.name + (ROLE === "read" ? " (nur lesen)" : "");
  $("#shareSlot").innerHTML = shareButton();
  renderFooter();
}
// Fußzeile auf jeder Seite: Version (sobald bekannt), GitHub, Doku, Lizenz
function renderFooter() {
  const ext = (href, text) =>
    `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  const version =
    EVENT && EVENT.app_version
      ? `<span>Version ${esc(EVENT.app_version)}</span>`
      : "";
  $("#foot").innerHTML = [
    version,
    ext(REPO_URL, "GitHub"),
    ext(REPO_URL + "#readme", "Doku"),
    ext(REPO_URL + "/blob/main/LICENSE", "Lizenz"),
  ]
    .filter(Boolean)
    .join("");
}
function renderHome() {
  $("#who").textContent = "DER PLAN";
  $("#shareSlot").innerHTML = "";
  $("#tabs").innerHTML = "";
  $("#view").innerHTML = `
  <div class="grid">
    <section class="card">
      <h2>Neue Veranstaltung</h2>
      <p class="muted">Die Links werden an deine E-Mail-Adresse gesendet. Sie sind der einzige Zugang zur Veranstaltung. Bitte als Lesezeichen speichern.
        Eine Veranstaltung wird automatisch gelöscht, wenn sie ein Jahr lang nicht aufgerufen wird.</p>
      <form class="stack" id="createForm">
        <label>Geheimwort <input name="secret" type="password" required autocomplete="off" placeholder="Bitte beim Hoster erfragen."></label>
        <label>Name <input name="name" maxlength="120" required placeholder="z. B. Gurtstagsparty 2028"></label>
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
        <div class="stack"><span class="lbl">Exportdatei (.json)</span>${filePicker()}</div>
        <button class="btn" type="submit">Importieren und Links per E-Mail senden</button>
      </form>
    </section>
  </div>`;

  wireFilePickers();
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
    if (file.size > 5_000_000)
      return toast("Die Datei ist zu groß (maximal 5 MB)");
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      return toast("Die Datei ist kein gültiges JSON");
    }
    try {
      const res = await api("POST", "/import", {
        secret: f.elements.secret.value,
        email: f.elements.email.value,
        keep_email: f.elements.keep_email.checked,
        data,
      });
      sent(f, res.message);
    } catch (err) {
      toast(err.message);
    }
  };
}
function renderInvalid(message) {
  $("#who").textContent = "DER PLAN";
  $("#shareSlot").innerHTML = "";
  $("#tabs").innerHTML = "";
  $("#view").innerHTML = `<section class="card"><h2>Zugang nicht möglich</h2>
    <p>${esc(message)}</p>
    <p class="muted">Öffne den Link aus deiner E-Mail vollständig, inklusive aller Zeichen am Ende.</p></section>`;
}
async function openEvent() {
  EVENT = await api("GET", "/event");
  ROLE = EVENT.role;
  setHeader();
  await show(current);
}
// Faktor: Chip in der Zeile, Eingabe im kleinen Dialog
const FACTORS = [
  [0, "Baby/Tier"],
  [0.25, "Kleinkind"],
  [0.5, "Kind"],
  [0.75, "Jugendlich"],
  [1, "Erwachsen"],
  [2, "Paar"],
  [2.5, "Familie"],
  [3, "Familie"],
  [3.5, "Familie"],
  [4, "Großfamilie"],
  [5, "Großfamilie"],
];
// Gruppen für den Dialog
const FACTOR_GROUPS = [
  ["Nur zählen", [0]],
  ["Kinder/Jugendliche", [0.25, 0.5, 0.75]],
  ["Erwachsene/Paare", [1, 2]],
  ["Familien", [2.5, 3, 3.5]],
  ["Großfamilien", [4, 5]],
];
const factorText = (v) => {
  // Ab 2,5 gilt jeder Wert als Familie, ab 4 als Großfamilie
  const n = Number(v);
  const label =
    n >= 4
      ? "Großfamilie"
      : n >= 2.5
        ? "Familie"
        : (FACTORS.find(([f]) => f === n) || [])[1];
  return `× ${fmtNum(n)}${label ? ` (${label})` : ""}`;
};
// Das versteckte Textfeld trägt den Wert (defaultValue bleibt für "ungespeichert" erhalten)
const factorField = (v) =>
  `<div class="mini factor-field"><span class="lbl">Faktor/Personen</span><input type="text" name="factor" value="${v}" hidden><button type="button" class="btn ghost" data-factor aria-haspopup="dialog" aria-label="Faktor/Personen ${fmtNum(Number(v))} ändern">${fmtNum(Number(v))}</button></div>`;

document.addEventListener("click", (ev) => {
  const chip = ev.target.closest("[data-factor]");
  if (!chip || chip.disabled) return;
  const input = chip.parentElement.querySelector("input");
  const dlg = document.createElement("dialog");
  dlg.className = "share-dialog factor-dialog";
  const before = input.value;
  dlg.innerHTML = `<h2>Faktor/Personen</h2>
    <p class="muted">Gewichtet Kosten und Essensmengen (1 = ein Erwachsener), aufgerundet ergibt es die Betten und Autoplätze. Mit 0 wird jemand nur aufgezählt.</p>
    <div class="stepper"><button type="button" class="btn ghost" data-step="-0.25" aria-label="Faktor/Personen verringern">−</button><output aria-live="polite"></output><button type="button" class="btn ghost" data-step="0.25" aria-label="Faktor/Personen erhöhen">+</button></div>
    <div class="presets">${FACTOR_GROUPS.map(([title, values]) => `<span class="muted">${title}</span><span class="preset-row">${values.map((f) => `<button type="button" class="btn ghost" data-set="${f}">${fmtNum(f)}</button>`).join("")}</span>`).join("")}</div>
    <div class="row end"><button type="button" class="btn ghost" data-cancel>Abbrechen</button><button type="button" class="btn" data-ok>Fertig</button></div>`;
  const set = (v) => {
    input.value = Math.min(9, Math.max(0, v));
    chip.textContent = fmtNum(Number(input.value));
    chip.setAttribute("aria-label", `Faktor/Personen ${chip.textContent} ändern`);
    dlg.querySelector("output").textContent = fmtNum(Number(input.value));
    dlg
      .querySelectorAll("[data-set]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", b.dataset.set === input.value),
      );
  };
  dlg.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.step) set(Number(input.value) + Number(b.dataset.step));
    else if (b.dataset.set) set(Number(b.dataset.set));
    else dlg.close("ok" in b.dataset ? "ok" : "");
  };
  // Abbrechen und Esc stellen den alten Wert wieder her
  dlg.addEventListener("close", () => {
    if (dlg.returnValue !== "ok") set(Number(before));
    dlg.remove();
  });
  document.body.append(dlg);
  set(Number(input.value));
  dlg.showModal();
});

// "Bis" folgt "Von": die Dauer bleibt gleich
document.addEventListener("change", (ev) => {
  const from = ev.target;
  if (from.name !== "date_from" || !from.value) return;
  const to = from.form.elements.date_to;
  const prev = from.dataset.prev || from.defaultValue;
  const days =
    prev && to.value >= prev ? Date.parse(to.value) - Date.parse(prev) : 0;
  to.value = new Date(Date.parse(from.value) + days).toISOString().slice(0, 10);
  from.dataset.prev = from.value;
});

// Farbschema nur in diesem Browser
const PALETTES = [
  ["", "Standard"],
  ["meer", "Meer"],
  ["beere", "Beere"],
  ["sonne", "Sonne"],
];
const PALETTE_KEY = "der-plan-farben";
function setPalette(name) {
  document.documentElement.dataset.palette = name;
  try {
    localStorage.setItem(PALETTE_KEY, name);
  } catch {}
}
try {
  document.documentElement.dataset.palette =
    localStorage.getItem(PALETTE_KEY) || "";
} catch {}

async function start() {
  $("#brand").onclick = () => {
    if (!EVENT) return;
    editingWish = null;
    editingPart = null;
    editingList = null;
    editingShop = null;
    window.scrollTo({ top: 0 });
    show(TABS[0][0]);
  };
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
  document.addEventListener("keydown", (ev) => {
    if (
      ev.key !== "Escape" ||
      (editingShop === null && editingWish === null && editingList === null)
    )
      return;
    editingShop = editingWish = editingList = null;
    renderView($("#view")).catch(() => {});
  });
  setInterval(checkRevision, 3000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshIfIdle();
  });
  window.addEventListener("focus", refreshIfIdle);
}

if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("sw.js").catch(() => {});
start();
renderFooter();
