# Reverse-Proxy und HTTPS

Der Server in DER PLAN spricht nur **HTTP** auf Port 8080 und kennt kein TLS. Für den Betrieb im Internet gehört deshalb ein Reverse-Proxy mit HTTPS davor. Das ist wichtig, weil der Zugangscode (Magic-Link) in der Adresse steht und bei jedem API-Aufruf im Header mitgeschickt wird.

## Anforderungen an den Proxy

- **Eigene (Sub-)Domain.** Die App muss unter dem Wurzelpfad `/` laufen, zum Beispiel `https://plan.example.de/`. Ein Betrieb unter einem Unterpfad wie `https://example.de/plan/` wird **nicht unterstützt**: Das Frontend ruft die Schnittstelle fest unter `/api/…` auf.
- **Alle Pfade** an den Container auf Port 8080 weiterleiten, nicht nur `/api`. Die Veranstaltungsseiten haben die Form `/<Code>`.
- **`BASE_URL`** auf die öffentliche Adresse setzen, zum Beispiel `https://plan.example.de` (siehe [Konfiguration](installation-and-configuration.md#konfiguration)).
- **Anfragegröße:** Der Import von Exportdateien schickt bis zu 6 MB. Hat der Proxy ein Größenlimit, muss es darüber liegen. Bei Traefik gibt es standardmäßig keines.
- **`TRUST_PROXY=1`** setzen. Dann begrenzt der Server Fehlversuche beim Geheimwort je Absender statt gemeinsam. Der Proxy muss dafür `X-Forwarded-For` setzen (Traefik tut das), und Port 8080 darf nicht zusätzlich direkt erreichbar sein.
- Websockets und Sticky Sessions sind **nicht nötig**. In den Logs der App erscheint als Client-Adresse die des Proxys.

## Beispiel: Traefik (Docker-Provider)

Voraussetzung: Traefik läuft bereits, hat einen HTTPS-Einstiegspunkt und einen Zertifikats-Resolver, und ihr gemeinsames Docker-Netzwerk ist ein externes Netzwerk. Die Namen im Beispiel (`proxy`, `websecure`, `letsencrypt`) und die Domain sind **Platzhalter** und an die eigene Traefik-Konfiguration anzupassen.

Als `docker-compose.yml` (ersetzt die mitgelieferte Datei, die Portfreigabe entfällt):

    services:
      app:
        image: ghcr.io/phil-bot/der-plan:latest
        restart: unless-stopped
        environment:
          BASE_URL: ${BASE_URL:-https://plan.example.de}
          CREATE_SECRET: ${CREATE_SECRET:-}
          MAX_EVENTS_PER_DAY: ${MAX_EVENTS_PER_DAY:-10}
          SMTP_HOST: ${SMTP_HOST:-}
          SMTP_PORT: ${SMTP_PORT:-587}
          SMTP_USER: ${SMTP_USER:-}
          SMTP_PASSWORD: ${SMTP_PASSWORD:-}
          SMTP_FROM: ${SMTP_FROM:-}
          MAIL_MODE: ${MAIL_MODE:-}
          TRUST_PROXY: ${TRUST_PROXY:-1}
        volumes:
          - der-plan-data:/data
        networks:
          - proxy
        labels:
          - traefik.enable=true
          - traefik.docker.network=proxy
          - traefik.http.routers.der-plan.rule=Host(`plan.example.de`)
          - traefik.http.routers.der-plan.entrypoints=websecure
          - traefik.http.routers.der-plan.tls=true
          - traefik.http.routers.der-plan.tls.certresolver=letsencrypt
          - traefik.http.services.der-plan.loadbalancer.server.port=8080

    volumes:
      der-plan-data:

    networks:
      proxy:
        external: true

Erläuterungen:

- `traefik.docker.network` sagt Traefik, über welches Netzwerk es den Container erreicht. Das ist nötig, wenn der Container in mehreren Netzwerken hängt.
- `loadbalancer.server.port=8080` ist der Port **im Container**.
- Die Weiterleitung von HTTP auf HTTPS richtet man üblicherweise global in Traefik ein (Einstiegspunkt `web` mit Umleitung auf `websecure`). Sie gehört nicht in dieses Compose-File.
- In der `.env` steht dann `BASE_URL=https://plan.example.de`.

### Optional: HSTS

Die App setzt keinen `Strict-Transport-Security`-Header. Wer ihn möchte, ergänzt eine Middleware an der Router-Zeile:

          - traefik.http.middlewares.der-plan-hsts.headers.stsSeconds=31536000
          - traefik.http.routers.der-plan.middlewares=der-plan-hsts

Das erst aktivieren, wenn HTTPS dauerhaft funktioniert.

### Zugriffslogs und der Zugangscode

Beim Laden einer Veranstaltung steht der Code im **Pfad** der Adresse (`/<Code>`). Ein Zugriffslog des Proxys enthält diesen Pfad und damit die Zugangslinks. Die API-Aufrufe tragen den Code dagegen im Header und tauchen im Pfad nicht auf. Die App selbst maskiert Codes in ihren Logs.

- Das Zugriffslog von Traefik ist standardmäßig aus. Wer es einschaltet, sollte die Logs knapp halten und gut schützen.
- Beim JSON-Format lässt sich das Feld `RequestPath` verwerfen, bei Traefik zum Beispiel über `accesslog.fields.names.RequestPath=drop`. Die genaue Syntax steht in der Traefik-Dokumentation.

## Prüfen

Nach dem Start im Browser `https://plan.example.de/` öffnen. Die Startseite muss erscheinen. Ohne Browser:

    curl -s https://plan.example.de/api/version

liefert die Version als JSON, zum Beispiel `{"app_version": "dev"}`.

Typische Fehler:

| Symptom | Ursache |
|---|---|
| 404 von Traefik | Container nicht im Netzwerk `proxy`, falscher Host in der Regel oder `traefik.enable=true` fehlt. |
| 502/504 | Falscher Container-Port (muss 8080 sein) oder mehrere Netzwerke ohne `traefik.docker.network`. |
| Links in Mails und im Teilen-Dialog zeigen auf `localhost` | `BASE_URL` nicht gesetzt oder falsch. |
| Die App lädt, aber alle Aufrufe schlagen fehl | Betrieb unter einem Unterpfad. Eigene Subdomain verwenden. |

## Siehe auch

- [Installation und Konfiguration](installation-and-configuration.md)
- [Wartung und Kommandozeile](maintenance-and-cli.md)
