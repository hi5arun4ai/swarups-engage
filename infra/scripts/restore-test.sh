#!/usr/bin/env bash
# Proves the latest backup can actually be restored, without touching the live database.
# Restores engage.dump into a scratch database, counts rows, then drops it.
# Usage: infra/scripts/restore-test.sh [backup-folder]   (default: newest in BACKUP_DIR)
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source .env; set +a

SRC="${1:-$(ls -1d "$BACKUP_DIR"/*/ | sort | tail -1)}"
echo "testing restore of $SRC"
(cd "$SRC" && sha256sum -c SHA256SUMS --quiet)

PSQL="docker compose exec -T postgres psql -U engage_owner -v ON_ERROR_STOP=1 -q"
$PSQL -d postgres -c "drop database if exists engage_restore_test" -c "create database engage_restore_test"
docker compose exec -T postgres pg_restore -U engage_owner -d engage_restore_test --no-owner --exit-on-error < "$SRC/engage.dump"
$PSQL -d engage_restore_test -At -c "select 'migrations=' || count(*) from schema_migrations" \
  -c "select 'tenants=' || count(*) from tenants" -c "select 'inbound_events=' || count(*) from inbound_events"
$PSQL -d postgres -c "drop database engage_restore_test"
echo "RESTORE TEST PASSED"
