"use strict";
// Farbschema und Darstellung (hell, dunkel, System): nur in diesem Browser.
// Diese Datei wird im <head> geladen, damit die Auswahl vor dem ersten Zeichnen gilt.
const PALETTES = [
  ["", "Standard"],
  ["meer", "Meer"],
  ["beere", "Beere"],
  ["sonne", "Sonne"],
];
const THEMES = [
  ["", "System"],
  ["light", "Hell"],
  ["dark", "Dunkel"],
];
const PALETTE_KEY = "der-plan-farben";
const THEME_KEY = "der-plan-darstellung";

const currentPalette = () => document.documentElement.dataset.palette || "";
const currentTheme = () => document.documentElement.dataset.theme || "";

function setPalette(name) {
  document.documentElement.dataset.palette = name;
  try {
    localStorage.setItem(PALETTE_KEY, name);
  } catch {}
}
// "" bedeutet System: Das Attribut fehlt, dann entscheidet das Gerät.
function setTheme(name) {
  if (name === "light" || name === "dark")
    document.documentElement.dataset.theme = name;
  else delete document.documentElement.dataset.theme;
  try {
    localStorage.setItem(THEME_KEY, name);
  } catch {}
}
try {
  document.documentElement.dataset.palette =
    localStorage.getItem(PALETTE_KEY) || "";
  const theme = localStorage.getItem(THEME_KEY);
  if (theme === "light" || theme === "dark")
    document.documentElement.dataset.theme = theme;
} catch {}
