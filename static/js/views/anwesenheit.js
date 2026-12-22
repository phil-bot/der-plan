"use strict";
// ---------- Personen (Teilnehmer und Anwesenheit) ----------
let partFormOpen = false;
const CLOCK_ICON =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3.5 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
function partRow(p) {
  if (p.id !== editingPart) {
    return `<li><span class="main">${esc(p.name)}${p.factor !== 1 ? ` <span class="muted">${factorText(p.factor)}</span>` : ""}${p.group_name ? `<br><span class="muted">${esc(p.group_name)}</span>` : ""}</span>
      <button class="btn ghost icon" data-part-edit="${p.id}" aria-label="${esc(p.name)} bearbeiten" title="Bearbeiten">${icon("edit")}</button></li>`;
  }
  return `<li><form class="row" data-part-form="${p.id}" style="flex:1">
      <label class="grow2">Name <input name="name" maxlength="80" required value="${esc(p.name)}"></label>
      <label>Gruppe (optional) <input name="group_name" maxlength="80" value="${esc(p.group_name)}"></label>
      ${factorField(p.factor)}
      <button class="btn danger icon" data-part-del="${p.id}" aria-label="${esc(p.name)} entfernen" title="Entfernen">${icon("trash")}</button>
      ${ibtn("save", "Speichern", { type: "submit" })}
    </form></li>`;
}
async function anwesenheit(view) {
  const [people, presence] = await Promise.all([
    api("GET", "/participants"),
    api("GET", "/presence"),
  ]);
  const days = daysOf(EVENT);
  const here = new Set(presence.map((r) => `${r.participant_id}|${r.day}`));
  const times = new Map(presence.map((r) => [`${r.participant_id}|${r.day}`, [r.time_from, r.time_to]]));
  const firstLast = (pid) => {
    const own = days.filter((d) => here.has(`${pid}|${d}`));
    return [own[0], own[own.length - 1]];
  };
  // Ein Feld: Haken in der Mitte, Ankunft davor (erster Tag), Abreise dahinter (letzter Tag)
  const presCell = (p, d) => {
    const on = here.has(`${p.id}|${d}`);
    const [first, last] = firstLast(p.id);
    const t = times.get(`${p.id}|${d}`) || [];
    const timeBtn = (i, long) =>
      `<button type="button" class="time-btn" data-time="${i}" data-pid="${p.id}" data-day="${d}" aria-label="${long} ${esc(p.name)} am ${dayLabel(d)}: ${esc(t[i] || "Zeit eintragen")}" title="${long}">${t[i] ? esc(t[i]) : CLOCK_ICON}</button>`;
    return `<div class="pres ${on ? "on" : ""}">${d === first ? timeBtn(0, "Ankunft") : ""}<button type="button" class="dot" aria-pressed="${on}" data-pres-pid="${p.id}" ${p.factor ? "" : "data-zero"} data-pres-day="${d}"
      aria-label="${esc(p.name)} am ${dayLabel(d)}: ${on ? "anwesend" : "abwesend"}">${on ? "✓" : ""}</button>${d === last ? timeBtn(1, "Abreise") : ""}</div>`;
  };
  const peopleCard = `
  <section class="card">
    ${plusHead("Teilnehmer (Personen &amp; Familien)", "partPlus", partFormOpen, "Neuer Teilnehmer")}
    <p class="muted">Diese Liste wird überall verwendet: Kosten, Essen, Wünsche und Anwesenheit. Eine Familie kann als ein Teilnehmer geführt werden. Faktor/Personen zählt bei Kosten und Mengen (z. B. Kind 0,5, Familie 2,5). Für Betten und Autoplätze wird aufgerundet.</p>
    ${partFormOpen ? `
    <form class="row add-row" id="partForm">
      <label class="grow2">Name <input name="name" maxlength="80" required placeholder="z. B. Anna oder Familie Müller"></label>
      <label>Gruppe (optional) <input name="group_name" maxlength="80" placeholder="z. B. Anna &amp; Ben"></label>
      ${factorField(1)}
      ${newActions("partCancel")}
    </form>` : ""}
    <ul class="list">${people.map(partRow).join("") || '<li class="muted">Noch keine Teilnehmer.</li>'}</ul>
  </section>`;
  const calendar = `
  <section class="card calendar-wrap" aria-label="Anwesenheit als Kalender">
    <h2 class="cal-title">Anwesenheit</h2>
    <p class="muted cal-note">Ein Tippen auf ein Feld schaltet die Anwesenheit um. Die Uhr vorn steht für die Ankunft, die Uhr hinten für die Abreise. Die Uhrzeiten bestimmen, bei welchen Mahlzeiten jemand mitgezählt wird.</p>
    <div class="cal-scroll"><table class="cal">
      <thead><tr><th scope="col">Teilnehmer</th>${days.map((d) => `<th scope="col">${dayLabel(d)}</th>`).join("")}</tr></thead>
      <tbody>${
        people
          .map(
            (p) =>
              `<tr><th scope="row">${esc(p.name)}</th>${days
                .map((d) => `<td>${presCell(p, d)}</td>`)
                .join("")}</tr>`,
          )
          .join("") || '<tr><td class="muted">Noch keine Teilnehmer.</td></tr>'
      }</tbody>
      <tfoot><tr><th scope="row">Anwesend</th>${days.map((d) => `<td class="count" data-day="${d}">${people.filter((p) => p.factor && here.has(`${p.id}|${d}`)).length}</td>`).join("")}</tr></tfoot>
    </table></div>
  </section>`;
  view.innerHTML = peopleCard + (days.length ? calendar : noDatesCard());

  view.querySelectorAll("[data-time]").forEach((b) => (b.onclick = () => {
    const { pid, day } = b.dataset;
    const i = Number(b.dataset.time);
    const value = [...(times.get(`${pid}|${day}`) || ["", ""])];
    const dlg = document.createElement("dialog");
    const title = i ? "Abreise" : "Ankunft";
    dlg.className = "share-dialog time-dialog";
    dlg.innerHTML = `<form method="dialog" class="stack">
      <div class="card-head dialog-head"><h2>${title}, ${dayLabel(day)}</h2></div>
      <input type="time" name="t" value="${esc(value[i] || "")}" aria-label="Uhrzeit ${title}">
      <div class="row end">
        ${value[i] ? ibtn("trash", "Zeit löschen", { cls: "danger", attrs: "data-clear" }) : ""}
        ${ibtn("close", "Abbrechen", { cls: "ghost", attrs: "data-close" })}
        ${ibtn("save", "Speichern", { type: "submit", attrs: 'value="save"' })}
      </div>
    </form>`;
    dlg.querySelector("[data-close]").onclick = () => dlg.close("");
    const clear = dlg.querySelector("[data-clear]");
    if (clear) clear.onclick = () => {
      dlg.querySelector("input").value = "";
      dlg.close("save");
    };
    document.body.append(dlg);
    dlg.onclose = async () => {
      const ok = dlg.returnValue === "save";
      value[i] = dlg.querySelector("input").value;
      dlg.remove();
      if (!ok) return;
      await quiet(act("PUT", "/presence", { participant_id: pid, day, present: true, time_from: value[0], time_to: value[1] }));
      anwesenheit(view);
    };
    dlg.showModal();
  }));

  $("#partPlus").onclick = () => {
    partFormOpen = !partFormOpen;
    anwesenheit(view);
  };
  if (partFormOpen) {
    $("#partCancel").onclick = () => $("#partPlus").click();
    // Formular bleibt offen, damit mehrere Personen nacheinander angelegt werden können
    $("#partForm").onsubmit = async (ev) => {
      ev.preventDefault();
      await quiet(act("POST", "/participants", formData(ev.target)));
      await anwesenheit(view);
      $("#partForm input")?.focus();
    };
  }
  view.querySelectorAll("[data-part-edit]").forEach(
    (b) =>
      (b.onclick = () => {
        editingPart = editingPart === Number(b.dataset.partEdit) ? null : Number(b.dataset.partEdit);
        anwesenheit(view);
      }),
  );
  view.querySelectorAll("[data-part-form]").forEach(
    (f) =>
      (f.onsubmit = async (ev) => {
        ev.preventDefault();
        await quiet(
          act("PATCH", "/participants/" + f.dataset.partForm, formData(f)),
        );
        editingPart = null;
        anwesenheit(view);
      }),
  );
  view.querySelectorAll("[data-part-cancel]").forEach(
    (b) =>
      (b.onclick = () => {
        editingPart = null;
        anwesenheit(view);
      }),
  );
  view.querySelectorAll("[data-part-del]").forEach(
    (b) =>
      (b.onclick = async () => {
        const p = people.find((x) => x.id === Number(b.dataset.partDel));
        if (!ask(`Teilnehmer „${p.name}“ entfernen?`)) return;
        await quiet(act("DELETE", "/participants/" + p.id));
        anwesenheit(view);
      }),
  );
  view.querySelectorAll("[data-pres-pid]").forEach(
    (b) =>
      (b.onclick = async () => {
        const on = b.getAttribute("aria-pressed") !== "true";
        b.disabled = true;
        try {
          await api("PUT", "/presence", {
            participant_id: Number(b.dataset.presPid),
            day: b.dataset.presDay,
            present: on,
          });
          await anwesenheit(view);
        } catch (e) {
          toast(e.message);
        } finally {
          b.disabled = false;
        }
      }),
  );
}
