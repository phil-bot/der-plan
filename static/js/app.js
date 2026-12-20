"use strict";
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
// ---------- Start: Anlegen und Import (Startseite) und Veranstaltung ----------
function setHeader() {
  $("#who").textContent = EVENT.name + (ROLE === "read" ? " (nur lesen)" : "");
  rememberEvent(TOKEN, EVENT.name, ROLE);
  renderFooter();
}
// Fußzeile im Seitenmenü: Version (sobald bekannt), GitHub, Doku, Lizenz
let APP_VERSION = "";
function renderFooter() {
  const ext = (href, text) =>
    `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  const v = APP_VERSION || (EVENT && EVENT.app_version) || "";
  $("#foot").innerHTML = [
    v ? `<span>Version ${esc(v)}</span>` : "",
    ext(REPO_URL, "GitHub"),
    ext(REPO_URL + "#readme", "Doku"),
    ext(REPO_URL + "/blob/main/LICENSE", "Lizenz"),
  ]
    .filter(Boolean)
    .join("");
}
// Die Version kommt ohne Anmeldung vom Server, damit sie auch auf der Startseite im Menü steht
async function loadVersion() {
  try {
    const res = await fetch("/api/version");
    const data = await res.json();
    APP_VERSION = typeof data.app_version === "string" ? data.app_version : "";
  } catch {
    /* offline: das Menü zeigt dann keine Version */
  }
  renderFooter();
}
function renderHome() {
  $("#who").textContent = "DER PLAN";
  $("#tabs").innerHTML = "";
  $("#view").innerHTML = `
  <section class="card">
    <h2>Meine Veranstaltungen</h2>
    <div class="stack" id="homeEvents"></div>
  </section>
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
  renderEventList($("#homeEvents"), "");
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
// ---------- Start ----------
async function start() {
  setupDrawer();
  loadVersion(); // ohne warten: das Menü füllt die Version nach
  $("#tabs").onclick = (ev) => {
    const b = ev.target.closest("[data-tab]");
    if (b) show(b.dataset.tab);
  };
  if (!TOKEN) return renderHome();
  try {
    await openEvent();
  } catch (e) {
    if (e.status === 401) markEventInvalid(TOKEN); // nicht bei Netzfehlern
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
