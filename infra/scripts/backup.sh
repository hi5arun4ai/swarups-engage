#!/usr/bin/env bash
# Nightly backup of the Engage and n8n databases (+ n8n files) to the external HDD,
# with an optional off-site copy to Cloudflare R2 via rclone.
# Cron (as the user that runs docker):  30 2 * * *  /path/to/repo/infra/scripts/backup.sh >> /var/log/engage-backup.log 2>&1
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source .env; set +a

: "${BACKUP_DIR:?set BACKUP_DIR in infra/.env}"
KEEP="${BACKUP_KEEP_DAYS:-14}"
STAMP="$(date +%Y-%m-%d_%H%M)"
DEST="$BACKUP_DIR/$STAMP"

if [ ! -d "$BACKUP_DIR" ]; then
  echo "backup target $BACKUP_DIR is missing (is the external drive mounted?)" >&2
  exit 1
fi
mkdir -p "$DEST"

echo "[$(date -Is)] dumping databases to $DEST"
docker compose exec -T postgres pg_dump -U engage_owner -d engage -Fc > "$DEST/engage.dump"
docker compose exec -T postgres pg_dump -U engage_owner -d n8n -Fc > "$DEST/n8n.dump"
docker compose exec -T postgres pg_dumpall -U engage_owner --globals-only > "$DEST/globals.sql"
if [ -n "$(docker compose ps --status running -q n8n)" ]; then
  docker compose exec -T n8n tar -C /home/node/.n8n -czf - . > "$DEST/n8n-files.tgz"
else
  echo "n8n is not running; skipping its files (its database is still dumped)"
fi

# A dump smaller than 1 KB means something went wrong.
for f in engage.dump n8n.dump; do
  if [ "$(stat -c%s "$DEST/$f")" -lt 1024 ]; then echo "$f looks empty" >&2; exit 1; fi
done
(cd "$DEST" && sha256sum ./* > SHA256SUMS)

if [ -n "${RCLONE_REMOTE:-}" ]; then
  echo "copying to $RCLONE_REMOTE/$STAMP"
  rclone copy "$DEST" "$RCLONE_REMOTE/$STAMP"
  rclone delete --min-age "${KEEP}d" "$RCLONE_REMOTE" && rclone rmdirs --leave-root "$RCLONE_REMOTE" || true
fi

find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP" -exec rm -rf {} +
echo "[$(date -Is)] backup done: $(du -sh "$DEST" | cut -f1)"
