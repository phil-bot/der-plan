#!/bin/bash
set -euo pipefail
unzip -u der-plan.zip -d .
python3 tests/test_costs.py
python3 tests/test_api.py
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
