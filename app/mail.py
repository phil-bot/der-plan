"""E-Mail-Versand per SMTP (Standardbibliothek).

Konfiguration über Umgebungsvariablen:
  SMTP_HOST, SMTP_PORT (587 = STARTTLS, 465 = SSL), SMTP_USER, SMTP_PASSWORD, SMTP_FROM
  MAIL_MODE=log  nur zum Testen: schreibt die Mail in die Container-Logs (enthält Links!)
"""
import os
import smtplib
import ssl
from email.message import EmailMessage


class MailError(Exception):
    pass


def configured():
    return bool(os.environ.get("SMTP_HOST")) or os.environ.get("MAIL_MODE") == "log"


def send(to, subject, body, attachments=None):
    """attachments: Liste aus (Dateiname, Bytes, MIME-Typ), z. B. ("export.json", b"...", "application/json")."""
    attachments = attachments or []
    subject = " ".join(subject.split())  # Zeilenumbrüche sind im Betreff nicht erlaubt
    if not os.environ.get("SMTP_HOST"):
        if os.environ.get("MAIL_MODE") == "log":
            files = "".join(f"\n[Anhang: {n}, {len(d)} Bytes]" for n, d, _ in attachments)
            print(f"[MAIL-LOG] an {to}: {subject}\n{body}{files}\n", flush=True)
            return
        raise MailError("SMTP nicht konfiguriert")
    host = os.environ["SMTP_HOST"]
    port = int(os.environ.get("SMTP_PORT", "587"))
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = os.environ.get("SMTP_FROM", "")
    msg["To"] = to
    msg.set_content(body)
    for filename, data, mimetype in attachments:
        maintype, _, subtype = mimetype.partition("/")
        msg.add_attachment(data, maintype=maintype, subtype=subtype or "octet-stream", filename=filename)
    try:
        ctx = ssl.create_default_context()
        if port == 465:
            smtp = smtplib.SMTP_SSL(host, port, context=ctx, timeout=20)
        else:
            smtp = smtplib.SMTP(host, port, timeout=20)
            smtp.starttls(context=ctx)
        with smtp:
            user = os.environ.get("SMTP_USER", "")
            if user:
                smtp.login(user, os.environ.get("SMTP_PASSWORD", ""))
            smtp.send_message(msg)
    except (smtplib.SMTPException, OSError) as e:
        raise MailError(str(e))
