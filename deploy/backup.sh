#!/usr/bin/env bash
# Saves a compressed copy of the database to ~/leadoko-backups and keeps the last 14 (docs/deploy.md, Backups).
#   bash deploy/backup.sh        or daily from cron:  0 3 * * * bash /path/to/leadoko/deploy/backup.sh
set -euo pipefail
mkdir -p "$HOME/leadoko-backups"
file="$HOME/leadoko-backups/leadoko-$(date -u +%Y%m%d-%H%M%S).sql.gz"
docker exec leadoko-postgres pg_dump -U leadoko -d leadoko | gzip > "$file"
chmod 600 "$file"
ls -1t "$HOME"/leadoko-backups/leadoko-*.sql.gz | tail -n +15 | xargs -r rm --
echo "Saved $file"
