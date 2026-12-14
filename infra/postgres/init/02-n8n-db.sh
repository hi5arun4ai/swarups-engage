#!/bin/sh
# Separate database and role for n8n, so it can never touch Engage tables.
set -eu
if [ -z "${N8N_DB_PASSWORD:-}" ]; then echo "N8N_DB_PASSWORD not set, skipping n8n database"; exit 0; fi
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -v pw="$N8N_DB_PASSWORD" <<'SQL'
create role n8n login password :'pw';
create database n8n owner n8n;
revoke connect on database engage from public;
grant connect on database engage to engage_app;
SQL
