FROM python:3.12-slim

LABEL org.opencontainers.image.title="DER PLAN" \
      org.opencontainers.image.description="Selbst gehostete Web-App zur Planung einer Veranstaltung: Kosten, Essen, Listen, Teilnehmer und Anwesenheit" \
      org.opencontainers.image.source="https://github.com/phil-bot/der-plan" \
      org.opencontainers.image.licenses="MIT"

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DB_PATH=/data/app.db PORT=8080
WORKDIR /app
# Keine Laufzeit-Abhaengigkeiten (nur Python-Standardbibliothek).
COPY app ./app
COPY static ./static
RUN useradd -u 1000 --create-home appuser && mkdir -p /data && chown -R appuser /data
USER appuser
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen(\"http://127.0.0.1:8080/\").status==200 else 1)"
CMD ["python", "-m", "app.main"]
