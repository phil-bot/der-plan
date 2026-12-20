"use strict";
// ---------- Veranstaltungen in diesem Browser merken ----------
// Nur im localStorage dieses Browsers. Der Server erfährt davon nichts und bekommt keine zusätzlichen Anfragen.
// Gespeichert werden die Links (Token), damit sie ohne Lesezeichen wieder aufrufbar sind.
const EVENTS_KEY = "der-plan-veranstaltungen";
const MAX_REMEMBERED = 30;

function loadEvents() {
  try {
    const list = JSON.parse(localStorage.getItem(EVENTS_KEY));
    return Array.isArray(list)
      ? list.filter((e) => e && typeof e.token === "string" && e.token)
      : [];
  } catch {
    return [];
  }
}
function saveEvents(list) {
  try {
    localStorage.setItem(EVENTS_KEY, JSON.stringify(list.slice(0, MAX_REMEMBERED)));
  } catch {}
}
// Zuletzt geöffnete Veranstaltung steht oben. Name und Rolle werden bei jedem Öffnen aktualisiert.
function rememberEvent(token, name, role) {
  if (!token) return;
  const rest = loadEvents().filter((e) => e.token !== token);
  saveEvents([{ token, name, role, last: Date.now() }, ...rest]);
}
function forgetEvent(token) {
  saveEvents(loadEvents().filter((e) => e.token !== token));
}
// Nur markieren, nie automatisch entfernen: Die Liste fragt den Server nicht ab (das würde die Löschfrist verlängern).
function markEventInvalid(token) {
  const list = loadEvents();
  const entry = list.find((e) => e.token === token);
  if (!entry) return;
  entry.invalid = true;
  saveEvents(list);
}

const homeUrl = () => BASE_PATH.replace(/[^/]*$/, "");
const eventUrl = (token) => homeUrl() + token;
// Akzeptiert den ganzen Link (auch .../?t=Code) oder nur den Code
function codeFromInput(text) {
  const s = String(text || "").trim();
  const m =
    s.match(/[?&]t=([A-Za-z0-9_-]{20,})/) ||
    s.match(/([A-Za-z0-9_-]{20,})\/?$/);
  return m ? m[1] : "";
}

// compact: im Seitenmenü ohne Datum
function eventItemHtml(e, current, compact = false) {
  const here = e.token === current;
  const info = [
    e.role === "read" ? "nur lesen" : "",
    e.invalid ? "nicht mehr erreichbar" : "",
    compact ? "" : `zuletzt ${fmtDE(fmtDay(new Date(e.last || Date.now())))}`,
  ]
    .filter(Boolean)
    .join(" · ");
  return `<li class="${here ? "current" : ""}">
    <a class="main ev-open" href="${esc(eventUrl(e.token))}" ${here ? 'aria-current="page"' : ""}>
      <strong>${esc(e.name || "Veranstaltung")}</strong>
      ${info ? `<span class="muted">${esc(info)}</span>` : ""}
    </a>
    <span class="item-actions">
      ${here && EVENT ? shareButton() : ""}
      <button type="button" class="btn ghost icon forget" data-forget="${esc(e.token)}" data-name="${esc(e.name || "Veranstaltung")}" aria-label="${esc(e.name || "Veranstaltung")} aus der Liste entfernen" title="Aus der Liste entfernen">${icon("trash")}</button>
    </span>
  </li>`;
}

// Liste und Formular "Link einfügen" in einen Container rendern (Seitenmenü und Startseite)
function renderEventList(box, current, compact = false) {
  const list = loadEvents();
  const empty = compact
    ? "Noch keine Veranstaltung gemerkt."
    : "In diesem Browser ist noch keine Veranstaltung gemerkt. Sie erscheint hier, sobald du einen Link öffnest.";
  box.innerHTML = `
    ${
      list.length
        ? `<ul class="list ev-list">${list.map((e) => eventItemHtml(e, current, compact)).join("")}</ul>`
        : `<p class="muted">${empty}</p>`
    }
    <form class="stack ev-join" data-join>
      ${compact ? "<h3>Veranstaltung öffnen</h3>" : '<span class="lbl">Link einer Veranstaltung einfügen</span>'}
      <div class="link-row"><input name="link" autocomplete="off" placeholder="Link oder Code" aria-label="Link oder Code einer Veranstaltung" required><button class="btn" type="submit">Öffnen</button></div>
    </form>
    ${compact ? "" : '<p class="muted">Die Links werden nur in diesem Browser gespeichert. Wer Zugriff auf dieses Gerät hat, kann die Veranstaltungen öffnen.</p>'}`;
  box.querySelectorAll("[data-forget]").forEach(
    (b) =>
      (b.onclick = () => {
        if (
          !ask(
            `„${b.dataset.name}“ aus der Liste entfernen? Die Veranstaltung selbst bleibt bestehen, der Link wird nur in diesem Browser vergessen.`,
          )
        )
          return;
        forgetEvent(b.dataset.forget);
        renderEventList(box, current, compact);
      }),
  );
  box.querySelector("[data-join]").onsubmit = (ev) => {
    ev.preventDefault();
    const code = codeFromInput(ev.target.elements.link.value);
    if (!code) return toast("Das ist kein gültiger Link einer Veranstaltung");
    location.href = eventUrl(code);
  };
}

// ---------- Seitenmenü ----------
// Schalter mit gleitender Markierung (Radio-Gruppe): options = [[wert, text], ...]
function renderSwitch(box, options, value, onChange, dots = false) {
  const name = box.id;
  box.style.setProperty("--n", options.length);
  box.innerHTML =
    '<span class="seg-thumb" aria-hidden="true"></span>' +
    options
      .map(
        ([k, l]) =>
          `<label class="seg-opt"><input type="radio" name="${name}" value="${esc(k)}"><span>${dots ? `<i class="seg-dot" data-p="${esc(k)}"></i>` : ""}${esc(l)}</span></label>`,
      )
      .join("");
  const inputs = [...box.querySelectorAll("input")];
  const set = (v) => {
    const i = Math.max(0, options.findIndex(([k]) => k === v));
    box.style.setProperty("--i", i);
    inputs.forEach((el, n) => (el.checked = n === i));
  };
  inputs.forEach((el) => (el.onchange = () => {
    set(el.value);
    onChange(el.value);
  }));
  set(value);
  return set;
}

// Das Logo in der Kopfzeile öffnet das Menü: Veranstaltungen, App-Einstellungen, App installieren, Fußzeile.
function setupDrawer() {
  const dlg = $("#drawer");
  animateDialog(dlg);
  $("#brandArrow").innerHTML = icon("chevron");
  $("#drawerClose").innerHTML = icon("close");
  $("#drawerHome").innerHTML = icon("add");
  $("#drawerClose").onclick = () => closeDialog(dlg);
  dlg.onclick = (ev) => {
    // Klick auf den abgedunkelten Rand schließt, Klicks auf Lücken im Menü nicht
    const r = dlg.getBoundingClientRect();
    const inside =
      ev.clientX >= r.left &&
      ev.clientX <= r.right &&
      ev.clientY >= r.top &&
      ev.clientY <= r.bottom;
    if (!inside) closeDialog(dlg);
  };
  $("#installBtn").onclick = installApp;
  $("#brand").onclick = () => {
    renderEventList($("#drawerList"), TOKEN, true);
    $("#drawerHome").href = homeUrl();
    $("#drawerHome").hidden = !TOKEN; // auf der Startseite überflüssig
    renderSwitch($("#palette"), PALETTES, currentPalette(), setPalette, true);
    renderSwitch($("#theme"), THEMES, currentTheme(), setTheme);
    renderInstall();
    dlg.classList.remove("closing");
    dlg.showModal();
  };
}
