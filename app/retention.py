"""Automatische Löschung nicht mehr genutzter Veranstaltungen.

Regel: Eine Veranstaltung wird gelöscht, wenn sie ein Jahr lang nicht aufgerufen wurde.
Als Aufruf zählt jeder Zugriff mit einem gültigen Link (Bearbeiten oder Lesen). Der Tag des letzten Aufrufs
steht in events.last_access (höchstens ein Schreibzugriff pro Tag). Fehlt er, gilt das Anlegedatum.
Ist eine E-Mail-Adresse hinterlegt (optional), geht vor der Löschung ein JSON-Export an sie. Schlägt der Versand
fehl, wird nicht gelöscht, und der nächste Lauf versucht es erneut. Ohne Adresse wird ohne Mail gelöscht.
Die Löschung ist endgültig. Es gibt keine Warnmail und keinen Papierkorb.
"""
import datetime
from contextlib import nullcontext

RETENTION_YEARS = 1


def add_years(d, years):
    """Datum um Jahre verschieben. 29. Februar wird am 28. Februar, wenn das Zieljahr kein Schaltjahr ist."""
    try:
        return d.replace(year=d.year + years)
    except ValueError:
        return d.replace(year=d.year + years, day=28)


def parse_day(s):
    return datetime.date.fromisoformat(s) if s else None


def last_use(last_access, created_at):
    """Tag des letzten Aufrufs. created_at ist ein SQLite-Zeitstempel wie 2026-12-01 10:00:00."""
    return parse_day(last_access) or parse_day((created_at or "")[:10]) or datetime.date.today()


def delete_on(last_access, created_at):
    """Tag, an dem die Veranstaltung gelöscht wird (ab diesem Tag gilt sie als abgelaufen)."""
    return add_years(last_use(last_access, created_at), RETENTION_YEARS)


def expired(conn, today=None):
    """Alle abgelaufenen Veranstaltungen als Liste von Zeilen (id, name, contact_email)."""
    today = today or datetime.date.today()
    return [r for r in conn.execute("SELECT id, name, contact_email, last_access, created_at FROM events").fetchall()
            if today >= delete_on(r["last_access"], r["created_at"])]


def purge_expired(conn, today=None, notify=None, lock=nullcontext()):
    """Löscht abgelaufene Veranstaltungen samt Daten und Zugangslinks. Gibt die Anzahl zurück.

    notify(zeile) sendet den Export an die hinterlegte Adresse und wirft bei einem Fehler eine Ausnahme.
    Veranstaltungen mit Adresse werden nur gelöscht, wenn der Export gesendet werden konnte.
    lock schützt die Datenbankzugriffe; notify läuft ohne ihn und muss selbst sperren."""
    deleted = 0
    with lock:
        due = expired(conn, today)
    for ev in due:
        if ev["contact_email"]:
            if notify is None:
                continue
            try:
                notify(ev)
            except Exception as e:  # später erneut versuchen, nichts löschen
                print(f"Export vor der Löschung von Veranstaltung {ev['id']} fehlgeschlagen: {e}. Neuer Versuch beim nächsten Lauf.", flush=True)
                continue
        with lock:
            # Während des Versands kann die Veranstaltung wieder aufgerufen worden sein
            if not any(r["id"] == ev["id"] for r in expired(conn, today)):
                continue
            conn.execute("DELETE FROM events WHERE id = ?", (ev["id"],))
            conn.commit()
        deleted += 1
    return deleted
