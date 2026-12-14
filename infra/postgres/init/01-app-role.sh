#!/bin/sh
# Runs once, when the Postgres data volume is first created.
# Creates the low-privilege role the app and worker connect as. It does NOT bypass row-level security.
set -eu
: "${ENGAGE_APP_PASSWORD:?ENGAGE_APP_PASSWORD must be set}"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v pw="$ENGAGE_APP_PASSWORD" <<'SQL'
create role engage_app login password :'pw' nosuperuser nocreatedb nocreaterole nobypassrls;
SQL
