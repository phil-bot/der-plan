"use strict";
// ---------- Wer bringt es mit / Wer kocht: Gruppen statt Mitglieder ----------
// Auswahlwerte: "p:<id>" für eine Person, "g:<Gruppenname>" für eine Gruppe.
// Teilnehmer mit Gruppe erscheinen nur über ihre Gruppe, Teilnehmer ohne Gruppe einzeln.
const personKey = (p) => (p.group_name ? `g:${p.group_name}` : `p:${p.id}`);
const whoLabel = (key, people) => {
  if (key.startsWith("g:")) return key.slice(2);
  const p = people.find((x) => personKey(x) === key);
  return p ? p.name : "Nicht mehr vorhanden";
};
function whoOptions(list, selectedKey, emptyLabel) {
  const seen = new Set();
  const opts = [];
  for (const p of list) {
    const key = personKey(p);
    if (seen.has(key)) continue;
    seen.add(key);
    opts.push([key, p.group_name || p.name]);
  }
  if (selectedKey && !seen.has(selectedKey)) {
    opts.push([
      selectedKey,
      selectedKey.startsWith("g:")
        ? selectedKey.slice(2)
        : "Nicht mehr vorhanden",
    ]);
  }
  return (
    (emptyLabel !== null
      ? `<option value="">${esc(emptyLabel)}</option>`
      : "") +
    opts
      .map(
        ([k, label]) =>
          `<option value="${esc(k)}" ${k === selectedKey ? "selected" : ""}>${esc(label)}</option>`,
      )
      .join("")
  );
}
// Schlüssel aus den Daten: Gruppe, wenn der Eintrag eine Gruppe hat (auch bei älteren Einträgen einer Person in einer Gruppe)
const wishKey = (i) =>
  i.group_name
    ? `g:${i.group_name}`
    : i.participant_id
      ? i.participant_group
        ? `g:${i.participant_group}`
        : `p:${i.participant_id}`
      : "";
const cookKey = (m) =>
  m.cook_group
    ? `g:${m.cook_group}`
    : m.cook_id
      ? m.cook_participant_group
        ? `g:${m.cook_participant_group}`
        : `p:${m.cook_id}`
      : "";
const isBring = (i) => Boolean(i.participant_id || i.group_name);
// Schlüssel in die beiden API-Felder übersetzen: nur eines ist gesetzt
function whoFields(key, personField, groupField) {
  if (key && key.startsWith("g:"))
    return { [personField]: "", [groupField]: key.slice(2) };
  if (key && key.startsWith("p:"))
    return { [personField]: key.slice(2), [groupField]: "" };
  return { [personField]: "", [groupField]: "" };
}
