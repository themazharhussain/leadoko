#!/usr/bin/env bash
# Builds and (re)starts everything on the server (docs/deploy.md, Free on one server). Run from anywhere:
#   bash deploy/deploy.sh
# Order matters: the database first, then new tables, then the new code, so new code always finds its tables.
set -euo pipefail
cd "$(dirname "$0")/.."

for file in deploy/.env apps/api/.env.production apps/worker/.env.production \
  apps/web/.env.production apps/customer/.env.production apps/admin/.env.production; do
  [[ -f "$file" ]] || { echo "Missing $file. Run: pnpm setup:production <your domain>" >&2; exit 1; }
done

setting() { grep -E "^$1=" "$2" | head -1 | cut -d= -f2- | sed -E 's/[[:space:]]+#.*$//'; }
DOMAIN="$(setting LEADOKO_DOMAIN deploy/.env)"

echo "== Database and Valkey"
docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d --wait

echo "== Install and build"
pnpm install --frozen-lockfile
pnpm build:api
pnpm build:worker
# Next.js reads each app's .env.production while building, so the addresses are baked in here.
NODE_ENV=production pnpm build:web
NODE_ENV=production pnpm build:customer
NODE_ENV=production pnpm build:admin

echo "== Database tables"
DATABASE_URL="$(setting DATABASE_URL apps/api/.env.production)" pnpm --filter @leadoko/dal db:migrate:status || true
DATABASE_URL="$(setting DATABASE_URL apps/api/.env.production)" pnpm --filter @leadoko/dal db:migrate:deploy

echo "== HTTPS for $DOMAIN"
sed "s/{\$LEADOKO_DOMAIN}/$DOMAIN/g" deploy/Caddyfile | sudo tee /etc/caddy/Caddyfile >/dev/null
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl reload caddy

echo "== Apps"
pm2 startOrReload ecosystem.config.cjs --env production
pm2 save

echo
echo "Live: https://$DOMAIN  https://app.$DOMAIN  https://admin.$DOMAIN  https://api.$DOMAIN"
