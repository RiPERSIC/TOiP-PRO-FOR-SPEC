#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."
if [ ! -f .env ]; then
  python3 -c 'from pathlib import Path; import secrets; Path(".env").write_text(Path(".env.example").read_text().replace("REPLACE_WITH_RANDOM_SECRET_AT_LEAST_32_CHARACTERS",secrets.token_hex(32)))'
fi
docker compose up --build -d
printf '%s\n' 'API: http://localhost:8000/api/v1' 'Swagger: http://localhost:8000/docs'
