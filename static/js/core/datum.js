"use strict";
// ---------- Datum und Auswahl-Hilfen ----------
function fmtDay(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fmtDE(iso) {
  const [y, m, d] = String(iso).split("-");
  return `${d}.${m}.${y}`;
}
function daysOf(ev) {
  if (!ev || !ev.date_from || !ev.date_to) return [];
  const out = [];
  const d = new Date(ev.date_from + "T00:00");
  const end = new Date(ev.date_to + "T00:00");
  while (d <= end && out.length < 62) {
    out.push(fmtDay(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}
function dayLabel(iso) {
  return new Date(iso + "T00:00").toLocaleDateString("de-DE", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  });
}
function daySelect(name, days, selected) {
  // Ein Tag außerhalb des Zeitraums bleibt auswählbar, damit er beim Speichern nicht still verrutscht
  const list =
    selected && !days.includes(selected) ? [...days, selected].sort() : days;
  return `<select name="${name}">${list.map((d) => `<option value="${d}" ${d === selected ? "selected" : ""}>${dayLabel(d)}</option>`).join("")}</select>`;
}
function participantOptions(list, selected, emptyLabel) {
  return (
    (emptyLabel !== null
      ? `<option value="">${esc(emptyLabel)}</option>`
      : "") +
    list
      .map(
        (p) =>
          `<option value="${p.id}" ${p.id === selected ? "selected" : ""}>${esc(p.name)}${p.group_name ? ` (${esc(p.group_name)})` : ""}</option>`,
      )
      .join("")
  );
}
function noDatesCard() {
  return `<section class="card"><h2>Zeitraum fehlt</h2>
    <p>Diese Ansicht braucht den Zeitraum der Veranstaltung. Lege ihn unter Einstellungen fest.</p>
    <button class="btn" type="button" data-goto="einstellungen" data-allow-read>Zu den Einstellungen</button></section>`;
}
