<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/media/icon-dark.svg">
    <img src="static/media/icon-light.svg" alt="" width="128" height="128">
  </picture>
</p>

<h1 align="center">DER PLAN</h1>

<p align="center">
  <a href="https://github.com/phil-bot/der-plan/actions/workflows/docker-publish.yml"><img src="https://github.com/phil-bot/der-plan/actions/workflows/docker-publish.yml/badge.svg" alt="Docker Image"></a>
</p>

<p align="center">Selbst gehostete Web-App zur Planung gemeinsamer Aktionen.</p>

- Kosten fair teilen (Faktor je Teilnehmer, Anwesenheitstage)
- Essensplan mit Rezepten und automatischer Einkaufsliste
- Packlisten, Wünsche und Anwesenheit (Anreise und Abreise fließen in die Mengen je Mahlzeit ein)
- Mehrere Veranstaltungen im Browser merken (Seitenmenü mit Teilen und App-Einstellungen)
- Zugang per Magic-Link, keine Benutzerkonten
- Docker und SQLite, installierbar als App (PWA)

Außerdem: Anwesenheitszeiten, Zimmeraufteilung und Fahrgemeinschaften mit Fahrtkosten.

## Demo

- Eine Demo (lesend) ist hier zu sehen: https://der-plan.grothu.net/YGMyITE_2Y7w6OuCpJ-qRs76zGnirLDV

## Installation

    mkdir der-plan && cd der-plan
    curl -O https://raw.githubusercontent.com/phil-bot/der-plan/main/docker-compose.yml
    curl -o .env https://raw.githubusercontent.com/phil-bot/der-plan/main/.env.example
    # .env bearbeiten: BASE_URL, CREATE_SECRET und SMTP-Daten setzen
    docker compose up -d

Update (vorher [Backup](docs/operations/backup-and-update.md) empfohlen):

    docker compose pull && docker compose up -d

## Mehr

Dokumentation ([Übersicht](docs/README.md)):

- Anleitung für Nutzer: [Zugang, Funktionen, Export und Löschung](docs/guide/access-and-sharing.md)
- Betrieb: [Konfiguration](docs/operations/installation-and-configuration.md), [Reverse-Proxy (Traefik)](docs/operations/reverse-proxy.md), [Backup und Update](docs/operations/backup-and-update.md), [Wartung und Kommandozeile](docs/operations/maintenance-and-cli.md)
- Entwicklung: [Architektur](docs/development/architecture.md), [API](docs/development/api.md), [Tests und Release](docs/development/tests-and-release.md)

Lokal bauen:

    docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build

Tests:

    python3 tests/test_costs.py
    python3 tests/test_api.py
