"""Verwaltung über die Kommandozeile (nur für den Betreiber).

  python -m app.cli events                          alle Veranstaltungen mit ID und letztem Aufruf
  python -m app.cli new-event "Name" [von] [bis]    Veranstaltung ohne Mail anlegen, Links werden ausgegeben
  python -m app.cli token <event_id> write|read     zusätzlichen Link ausgeben
  python -m app.cli revoke <event_id>               alle Links einer Veranstaltung sperren
  python -m app.cli delete <event_id>               Veranstaltung und alle Daten löschen

Hinweis: Die Ausgabe enthält Links. Nur im Terminal des Betreibers verwenden.
"""
import sys
from app.db import connect, create_event, new_token
from app.main import public_url


def main(argv):
    conn = connect()
    cmd = argv[1] if len(argv) > 1 else ""
    if cmd == "events":
        for r in conn.execute("SELECT id, name, date_from, date_to, last_access FROM events ORDER BY id"):
            print(f"{r['id']}\t{r['name']}\t{r['date_from']} - {r['date_to']}\tzuletzt aufgerufen: {r['last_access']}")
        return 0
    if cmd == "new-event" and len(argv) >= 3:
        eid = create_event(conn, argv[2], argv[3] if len(argv) > 3 else "", argv[4] if len(argv) > 4 else "")
        print(f"Veranstaltung {eid} angelegt.")
        print(f"Schreiben: {public_url()}/?t={new_token(conn, eid, 'write')}")
        print(f"Lesen:     {public_url()}/?t={new_token(conn, eid, 'read')}")
        return 0
    if cmd == "token" and len(argv) >= 4 and argv[3] in ("write", "read"):
        print(f"{public_url()}/?t={new_token(conn, int(argv[2]), argv[3])}")
        return 0
    if cmd == "revoke" and len(argv) >= 3:
        conn.execute("UPDATE access_tokens SET revoked = 1, token_plain = '' WHERE event_id = ?", (int(argv[2]),))
        conn.commit()
        print("Links gesperrt.")
        return 0
    if cmd == "delete" and len(argv) >= 3:
        conn.execute("DELETE FROM events WHERE id = ?", (int(argv[2]),))
        conn.commit()
        print("Veranstaltung gelöscht.")
        return 0
    print(__doc__)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
