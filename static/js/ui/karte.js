"use strict";
// ---------- Gemeinsame Bausteine für Karten und Formulare ----------
// Kartenkopf mit + oben rechts
const plusHead = (title, id, open, label) =>
  `<div class="card-head"><h2>${title}</h2><button type="button" class="btn icon" id="${id}" aria-expanded="${open}" aria-label="${label}" title="${label}">${icon("add")}</button></div>`;
// Eingeblendetes Formular: Abbrechen und Haken
const newActions = (cancelId) =>
  `<div class="form-actions">${ibtn("close", "Abbrechen", { cls: "ghost", attrs: `id="${cancelId}"` })}${ibtn("save", "Speichern", { type: "submit" })}</div>`;
