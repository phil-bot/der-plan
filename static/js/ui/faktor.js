"use strict";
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
