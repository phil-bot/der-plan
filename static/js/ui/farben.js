"use strict";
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
