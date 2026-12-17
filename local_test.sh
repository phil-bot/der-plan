#!/bin/bash
set -euo pipefail
python3 tests/test_api.py tests/test_costs.py
cd ~/GitHub
unzip -u der-plan.zip -d der-plan/
cd der-plan/
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
