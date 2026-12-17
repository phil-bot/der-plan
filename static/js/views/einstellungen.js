"use strict";
// ---------- Einstellungen ----------
async function einstellungen(view) {
  const write = ROLE === "write";
  const contact = write
    ? `<form class="row" id="contactForm">
        <label class="grow2">E-Mail für den Export vor der Löschung (optional) <input name="email" type="email" maxlength="254" autocomplete="email" value="${esc(EVENT.contact_email || "")}"></label>
        ${ibtn("save", "Speichern", { type: "submit" })}
      </form>
      <p class="muted">${EVENT.has_contact_email ? "Vor der Löschung geht ein Export an diese Adresse." : "Ohne Adresse wird ohne Export gelöscht."}</p>`
    : `<p class="muted">${EVENT.has_contact_email ? "Vor der Löschung geht ein Export an die hinterlegte Adresse." : "Ohne Adresse wird ohne Export gelöscht."}</p>`;
  view.innerHTML = `
  <section class="card">
    <h2>Name und Zeitraum</h2>
    <form class="row ev-form" id="evForm">
      <label class="name">Name <input name="name" maxlength="120" required value="${esc(EVENT.name)}"></label>
      <label class="date">Von <input name="date_from" type="date" value="${esc(EVENT.date_from)}"></label>
      <label class="date">Bis <input name="date_to" type="date" value="${esc(EVENT.date_to)}"></label>
      ${ibtn("save", "Speichern", { type: "submit" })}
    </form>
    <p class="muted">Der Zeitraum bestimmt die Tage in Essensplan und Anwesenheit. Beide Daten angeben oder beide leer lassen.</p>
  </section>
  <section class="card">
    <h2>Darstellung</h2>
    <label>Farbschema (nur in diesem Browser) <select id="palette" data-allow-read>${PALETTES.map(([k, l]) => `<option value="${k}" ${k === (document.documentElement.dataset.palette || "") ? "selected" : ""}>${l}</option>`).join("")}</select></label>
  </section>
  <section class="card">
    <h2>Teilen</h2>
    <div class="stack" id="shareBox"></div>
  </section>
  <section class="card">
    <h2>Export und Import</h2>
    <h3>Export</h3>
    <p class="muted">Eine JSON-Datei mit allen Angaben dieser Veranstaltung. Sie enthält keine Zugangslinks und keine E-Mail-Adresse.</p>
    <button class="btn" type="button" id="exportBtn" data-allow-read>Als Datei exportieren</button>
    <h3>Import in diese Veranstaltung</h3>
    <p class="muted">Ersetzt <strong>alle Daten</strong> dieser Veranstaltung durch den Inhalt einer Exportdatei. Vorher ggf. exportieren, denn das lässt sich nicht rückgängig machen.
      Eine neue Veranstaltung aus einer Datei legt man auf der Startseite an.</p>
    <form class="row nowrap-file" id="importForm">
      ${filePicker("Exportdatei wählen (.json)")}
      <button class="btn danger" type="submit">Daten ersetzen</button>
    </form>
  </section>
  <section class="card">
    <h2>Löschung</h2>
    <p>Automatische Löschung am <strong>${fmtDE(EVENT.delete_on)}</strong></p>
    ${contact}
    <div class="row sep">
      <button class="btn danger" type="button" id="deleteBtn">${icon("trash")}Jetzt endgültig löschen</button>
    </div>
  </section>`;
  renderShare($("#shareBox"));
  $("#palette").onchange = (ev) => setPalette(ev.target.value);
  wireFilePickers();

  $("#evForm").onsubmit = async (ev) => {
    ev.preventDefault();
    try {
      EVENT = await act("PATCH", "/event", formData(ev.target));
      setHeader();
      toast("Gespeichert");
      einstellungen(view);
    } catch (e) {
      /* Hinweis zeigt act() */
    }
  };
  const cf = $("#contactForm");
  if (cf)
    cf.onsubmit = async (ev) => {
      ev.preventDefault();
      try {
        EVENT = await act("PATCH", "/event/contact", formData(ev.target));
        toast("Gespeichert");
        einstellungen(view);
      } catch (e) {
        /* Hinweis zeigt act() */
      }
    };
  $("#exportBtn").onclick = async () => {
    try {
      const data = await api("GET", "/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const slug =
        EVENT.name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") ||
        "veranstaltung";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `der-plan-${slug}-${fmtDay(new Date())}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) {
      toast(e.message);
    }
  };
  $("#importForm").onsubmit = async (ev) => {
    ev.preventDefault();
    const file = ev.target.elements.file.files[0];
    if (!file) return toast("Bitte eine Datei wählen");
    if (file.size > 5_000_000)
      return toast("Die Datei ist zu groß (maximal 5 MB)");
    if (!ask(`Alle Daten von „${EVENT.name}“ durch die Datei ersetzen?`))
      return;
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      return toast("Die Datei ist kein gültiges JSON");
    }
    try {
      await act("POST", "/event/import", { data });
    } catch (e) {
      return; // Hinweis zeigt act()
    }
    await openEvent();
    toast("Import abgeschlossen");
  };
  $("#deleteBtn").onclick = async () => {
    if (
      !ask(
        `„${EVENT.name}“ endgültig löschen? Alle Daten und Links gehen verloren.`,
      )
    )
      return;
    try {
      await act("DELETE", "/event");
    } catch (e) {
      return;
    }
    renderGone();
  };
}
function renderGone() {
  $("#who").textContent = "DER PLAN";
  $("#shareSlot").innerHTML = "";
  $("#tabs").innerHTML = "";
  $("#view").innerHTML = `<section class="card"><h2>Veranstaltung gelöscht</h2>
    <p>Die Veranstaltung und ihre Links sind entfernt. Eine neue Veranstaltung legt man auf der Startseite an oder importiert eine Exportdatei.</p></section>`;
}
