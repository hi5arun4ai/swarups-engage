#!/usr/bin/env bash
# Disaster recovery: replaces the LIVE Engage database with a backup. Stops web and worker first.
# Usage: infra/scripts/restore.sh <backup-folder>
set -euo pipefail
cd "$(dirname "$0")/.."
SRC="${1:?usage: restore.sh <backup-folder>}"
(cd "$SRC" && sha256sum -c SHA256SUMS --quiet)
read -r -p "This REPLACES the live engage database with $SRC. Type RESTORE to continue: " ok
[ "$ok" = "RESTORE" ] || { echo "aborted"; exit 1; }

docker compose stop web worker
PSQL="docker compose exec -T postgres psql -U engage_owner -v ON_ERROR_STOP=1 -q -d postgres"
$PSQL -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = 'engage' and pid <> pg_backend_pid()"
$PSQL -c "drop database engage" -c "create database engage"
$PSQL -c "revoke connect on database engage from public" -c "grant connect on database engage to engage_app"
docker compose exec -T postgres pg_restore -U engage_owner -d engage --exit-on-error < "$SRC/engage.dump"
docker compose up -d web worker
echo "restored from $SRC"
