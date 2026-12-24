# Deploying

The same steps work for a dev server and for production. Only the settings file differs. For a laptop, see the README.

## Free on one server

Everything (the five apps, PostgreSQL, Valkey and HTTPS) fits on one small server, such as Oracle Cloud's Always
Free ARM machine. The only cost is a domain you already own. The examples use `leadoko.example.com`; the website lives
there and the rest on subdomains of it, so the sign-in cookie never reaches the rest of your domain.

| Address                             | App                |
| ----------------------------------- | ------------------ |
| `https://leadoko.example.com`       | Website            |
| `https://app.leadoko.example.com`   | Customer dashboard |
| `https://admin.leadoko.example.com` | Admin dashboard    |
| `https://api.leadoko.example.com`   | API                |
1. **Server.** Create an Ubuntu 24.04 machine (on Oracle: Ampere A1 shape, the Always Free size). In the cloud's
   firewall (on Oracle: the subnet's security list) allow TCP 80 and 443 from anywhere.
2. **DNS.** Add four `A` records pointing at the server's public IP: `leadoko`, `app.leadoko`, `admin.leadoko` and
   `api.leadoko`. On Cloudflare set them to "DNS only" (grey cloud), so the API sees each caller's real address for
   its rate limits.
3. **Email.** In Resend (free plan: 100 emails a day) add `leadoko.example.com` as a sending domain, add the DNS records
   it shows, and create an API key.
4. **Set up the server**, logged in over SSH:

   ```bash
   git clone <this repo> leadoko && cd leadoko
   bash deploy/setup-server.sh          # Docker, Node 24, pnpm, PM2, Caddy, ports 80 and 443; then log out and in
   pnpm setup:production leadoko.example.com
   ```

   `setup:production` writes every app's `.env.production` with the addresses above, fresh secrets and
   `deploy/.env` with the database and Valkey passwords. In `apps/api/.env.production` and
   `apps/worker/.env.production` fill in `RESEND_API_KEY` and `SYSTEM_EMAIL_REPLY_TO` (the same in both).
5. **Deploy:** `bash deploy/deploy.sh`. It starts the database, builds everything, creates the tables, turns on HTTPS
   and starts the apps. Run the same command after every `git pull`.
6. **First staff account:** `APP_ENV=production pnpm --filter @leadoko/api script make-super-admin you@example.com`.

Sending starts switched off (`SENDING_DISABLED=true`); set it to `false` in both files and run `deploy.sh` once a test
campaign looks right. Back up the database daily with `bash deploy/backup.sh` (see the comment in it for cron), and
keep a copy of `MAILBOX_ENCRYPTION_KEY` somewhere safe.

**Google and Microsoft** are optional. To turn one on, fill in its settings in the files that list them (Microsoft and
the Google service account in both; "Sign in with Google" in the API's only) with redirect addresses on
the API (`https://api.leadoko.example.com/mailboxes/google/callback` and `.../mailboxes/microsoft/callback`), add the
same addresses in Google Cloud and Microsoft Entra, and run `deploy.sh`. Until Google verifies the app, only test users
you list in Google Cloud can connect a single Gmail account; whole-company connect and app passwords work for anyone.

## Ports

| Port | App                | Notes                                        |
| ---- | ------------------ | -------------------------------------------- |
| 3000 | Website            | Next.js                                      |
| 3001 | Customer dashboard | Next.js                                      |
| 3002 | Admin dashboard    | Next.js                                      |
| 3003 | API                | Routes under `/api/v1`; proxy it publicly    |
| 3004 | Engine health      | `GET /health`, this machine only, not public |

Give each web app its own address. Set `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CUSTOMER_URL`, `NEXT_PUBLIC_ADMIN_URL` and
`NEXT_PUBLIC_API_BASE_URL` in all three, so links between them work. `NEXT_PUBLIC_API_BASE_URL` is the API address
plus `/api/v1` (for example `https://api.leadoko.example.com/api/v1`); `API_URL` is the address without it. On the API set `WEB_URL`, `CUSTOMER_URL`,
`ADMIN_URL` and `API_URL`, and list the three web addresses in `CORS_ORIGINS`.

## Settings files

`APP_ENV` picks the settings file (`libs/application-generic/src/config/load-env.ts`). The API reads it from
`apps/api/`, the engine from `apps/worker/`. Each app's `.env.example` lists only the settings that app reads, with a
note on each; the real files keep just the section headers and values. The web apps share the same five settings.

| `APP_ENV`    | File               | Where          |
| ------------ | ------------------ | -------------- |
| not set      | `.env.local`       | your laptop    |
| `dev`        | `.env.development` | the dev server |
| `production` | `.env.production`  | production     |

Set `APP_ENV` once in the server's shell profile (`export APP_ENV=production`). Settings that PM2 or the shell already
give a process win over the file. The app checks every setting at startup and stops with a list of anything missing.

Three secrets are required and must be the same in the API and engine files: `BETTER_AUTH_SECRET`,
`LINK_SIGNING_SECRET` and `MAILBOX_ENCRYPTION_KEY` (each from `openssl rand -base64 32`). Back up
`MAILBOX_ENCRYPTION_KEY`: losing it makes every stored mailbox login and provider key unreadable. In production
`SWAGGER_ENABLED` must be `false`, and `MAIL_ALLOW_PRIVATE_HOSTS` and `MAIL_TLS_INSECURE` are ignored.

## First deploy

```bash
pnpm install --frozen-lockfile
pnpm build:api && pnpm build:worker
pnpm --filter @leadoko/dal db:migrate:status
pnpm --filter @leadoko/dal db:migrate:deploy      # creates every table on a new database
pm2 start ecosystem.config.cjs --env production   # or --env dev
pm2 save
```

## Every later deploy

```bash
pnpm install --frozen-lockfile
pnpm build:api && pnpm build:worker
pnpm --filter @leadoko/dal db:migrate:status
pnpm --filter @leadoko/dal db:migrate:deploy      # before restarting, so new code finds its tables
pm2 reload ecosystem.config.cjs --env production
```

Add before you remove: a column or field is added and deployed first, and removed in a later release. New indexes on
large tables are built in their own migration with `CREATE INDEX CONCURRENTLY`.

## Behind the proxy

The proxy terminates TLS and passes a single `X-Forwarded-For` value, which the API uses to find the caller's IP for
rate limits. Run the web apps with `next start -p <port>` after `pnpm build`.

## First staff account

```bash
pnpm --filter @leadoko/api script make-super-admin person@example.com   # shows the change, asks you to type "yes"
```

Then sign in with the emailed link; the link lands on the admin dashboard.

## Sending emails of our own (sign-in links, alerts)

`SYSTEM_EMAIL_PROVIDER` is `log` (written to the log, local only), `resend` or `sendgrid` (needs the matching key).
Use a real provider on any server.
