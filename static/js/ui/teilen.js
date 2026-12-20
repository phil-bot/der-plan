"use strict";
// ---------- Teilen ----------
function currentLink() {
  return `${location.origin}${BASE_PATH}${encodeURIComponent(TOKEN)}`;
}
// Steht im Seitenmenü bei der geöffneten Veranstaltung
function shareButton() {
  return ibtn("share", "Veranstaltung teilen", {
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
// Beide Links untereinander im Teilen-Dialog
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
  animateDialog(dlg);
  dlg.querySelector("form").addEventListener("submit", (ev) => {
    ev.preventDefault(); // Schließen-Knopf: erst ausblenden
    closeDialog(dlg);
  });
  renderShare(dlg.querySelector("[data-share-body]"));
  dlg.showModal();
}
function onDocClick(ev) {
  const btn = ev.target.closest("[data-share-open]");
  if (!btn) return;
  const menu = btn.closest("dialog");
  if (menu) closeDialog(menu); // Seitenmenü ausblenden, dann den Teilen-Dialog zeigen
  openShareDialog();
}
