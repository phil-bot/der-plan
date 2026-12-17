"use strict";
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
