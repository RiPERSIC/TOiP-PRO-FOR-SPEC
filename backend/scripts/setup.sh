#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")/.."
if [ ! -f .env ]; then
  secret=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')
  sed "s/REPLACE_WITH_RANDOM_SECRET_AT_LEAST_32_CHARACTERS/$secret/" .env.example > .env
fi
docker compose up --build -d
printf '%s\n' 'C# API: http://localhost:8000/api/v1' 'Swagger: http://localhost:8000/docs'
