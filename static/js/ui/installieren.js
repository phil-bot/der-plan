"use strict";
// ---------- App installieren (PWA) ----------
// Chrome, Edge, Android: Der Browser meldet "beforeinstallprompt", der Button löst den echten Dialog aus.
// iPhone und iPad (Safari): Es gibt keine Schnittstelle, der Button zeigt nur eine kurze Anleitung.
// Ist die App schon installiert (Standalone-Modus), gibt es keinen Button.
let installPrompt = null;

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  navigator.standalone === true;
const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); // iPad mit Desktop-Kennung
const canInstall = () => !isStandalone() && (!!installPrompt || isIos());

window.addEventListener("beforeinstallprompt", (ev) => {
  ev.preventDefault(); // eigenen Button statt der Browser-Leiste
  installPrompt = ev;
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  renderInstall();
});

// Button "App installieren" unter der Kopfzeile des Seitenmenüs ein- oder ausblenden (bei jedem Öffnen)
function renderInstall() {
  const btn = $("#installBtn");
  if (!btn) return;
  btn.innerHTML = `${icon("install")}App installieren`;
  $("#installHint").hidden = true;
  btn.hidden = !canInstall();
}

async function installApp() {
  if (installPrompt) {
    const ev = installPrompt;
    installPrompt = null; // der Dialog lässt sich nur einmal auslösen
    try {
      ev.prompt();
      await ev.userChoice;
    } catch {
      /* abgebrochen */
    }
    renderInstall();
    return;
  }
  if (isIos()) $("#installHint").hidden = !$("#installHint").hidden;
}
