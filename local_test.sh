#!/bin/bash
set -euo pipefail
cd ../
unzip -u der-plan.zip -d der-plan/
cd der-plan/
python3 tests/test_api.py tests/test_costs.py
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
