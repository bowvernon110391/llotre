#!/bin/sh
# Nightly Llotre backup: pg_dump (custom format) + attachments tarball, keep 14 days.
# Install: crontab -e  ->  15 3 * * * $HOME/apps/llotre/app/deploy/backup.sh >> $HOME/apps/llotre/backups/backup.log 2>&1
# Off-VPS copy: pull from your PC, e.g. `scp -r bullshid:apps/llotre/backups/<date> .`
set -eu
ROOT="${LLOTRE_ROOT:-$HOME/apps/llotre}"
OUT="$ROOT/backups/$(date +%Y%m%d-%H%M)"
mkdir -p "$OUT"

docker exec supabase-db pg_dump -U postgres -d postgres -Fc \
  --schema=public --schema=app_private --schema=auth --schema=cron \
  > "$OUT/db.dump"
tar -C "$ROOT/supabase-docker/volumes" -czf "$OUT/attachments.tgz" attachments

# Sanity: dump must list the cards table.
docker exec -i supabase-db pg_restore --list < "$OUT/db.dump" | grep -q "TABLE public cards" \
  || { echo "backup check FAILED: $OUT" >&2; exit 1; }

find "$ROOT/backups" -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +
echo "backup ok: $OUT ($(du -sh "$OUT" | cut -f1))"
