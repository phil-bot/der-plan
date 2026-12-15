FROM python:3.12-slim

LABEL org.opencontainers.image.title="DER PLAN" \
      org.opencontainers.image.description="Selbst gehostete Web-App zur Planung einer Veranstaltung: Kosten, Essen, Listen, Teilnehmer und Anwesenheit" \
      org.opencontainers.image.source="https://github.com/phil-bot/der-plan" \
      org.opencontainers.image.licenses="MIT"

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DB_PATH=/data/app.db PORT=8080
WORKDIR /app
# Keine Laufzeit-Abhaengigkeiten (nur Python-Standardbibliothek).

# Benutzer zuerst anlegen, damit die Dateien ihm beim Kopieren zugewiesen werden koennen.
RUN useradd -u 1000 --create-home appuser && mkdir -p /data && chown -R appuser /data

# --chown verhindert Permission-Fehler, falls Dateien auf dem Host restriktive Rechte (z. B. 600) haben.
COPY --chown=appuser:appuser app ./app
COPY --chown=appuser:appuser static ./static

USER appuser
# Version kommt vom Build (CI: Git-Tag), lokal "dev". Steht nach den COPY-Schritten, damit der Layer-Cache erhalten bleibt.
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen(\"http://127.0.0.1:8080/\").status==200 else 1)"
CMD ["python", "-m", "app.main"]
