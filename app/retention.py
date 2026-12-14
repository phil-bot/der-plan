"""Automatische Löschung alter Veranstaltungen.

Regel: Eine Veranstaltung wird gelöscht, sobald ihr letzter Tag zwei Jahre zurückliegt.
Letzter Tag ist das Bis-Datum. Ohne Bis-Datum gilt das Anlegedatum.
Der Zeitraum lässt sich verlängern (Spalte extended_until). Das Löschdatum ist dann das spätere der beiden Daten.
Die Löschung ist endgültig. Es gibt keine Warnmail und keinen Papierkorb.
"""
import datetime

RETENTION_YEARS = 2


def add_years(d, years):
    """Datum um Jahre verschieben. 29. Februar wird am 28. Februar, wenn das Zieljahr kein Schaltjahr ist."""
    try:
        return d.replace(year=d.year + years)
    except ValueError:
        return d.replace(year=d.year + years, day=28)


def parse_day(s):
    return datetime.date.fromisoformat(s) if s else None


def event_end(date_to, created_at):
    """Letzter Tag der Veranstaltung. created_at ist ein SQLite-Zeitstempel wie 2026-12-01 10:00:00."""
    return parse_day(date_to) or parse_day((created_at or "")[:10]) or datetime.date.today()


def delete_on(date_to, created_at, extended_until=""):
    """Tag, an dem die Veranstaltung gelöscht wird (ab diesem Tag gilt sie als abgelaufen)."""
    base = add_years(event_end(date_to, created_at), RETENTION_YEARS)
    ext = parse_day(extended_until)
    return max(base, ext) if ext else base


def extend(current, today):
    """Neues Löschdatum: zwei Jahre ab dem späteren von heute und dem bisherigen Löschdatum."""
    return add_years(max(current, today), RETENTION_YEARS)


def purge_expired(conn, today=None):
    """Löscht alle abgelaufenen Veranstaltungen samt Daten und Zugangslinks. Gibt die Anzahl zurück."""
    today = today or datetime.date.today()
    expired = [r["id"] for r in conn.execute(
        "SELECT id, date_to, created_at, extended_until FROM events").fetchall()
        if today >= delete_on(r["date_to"], r["created_at"], r["extended_until"])]
    for eid in expired:
        conn.execute("DELETE FROM events WHERE id = ?", (eid,))
    conn.commit()
    return len(expired)
