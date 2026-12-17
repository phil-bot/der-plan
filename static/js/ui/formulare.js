"use strict";
// ---------- Zimmer und Fahrten ----------
const places = (p) => Math.ceil(p.factor - 1e-9);
const field = (label, name, value, attrs = "") =>
  `<label>${label} <input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const choice = (label, name, value, options) =>
  `<label>${label} <select name="${name}">${options.map(([k, v]) => `<option value="${k}" ${k === value ? "selected" : ""}>${v}</option>`).join("")}</select></label>`;
