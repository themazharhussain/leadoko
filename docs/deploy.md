# Deploying

The same steps work for a dev server and for production. Only the settings file differs. For a laptop, see the README.

## Ports

| Port | App                | Notes                                        |
| ---- | ------------------ | -------------------------------------------- |
| 3000 | Website            | Next.js                                      |
| 3001 | Customer dashboard | Next.js                                      |
| 3002 | Admin dashboard    | Next.js                                      |
| 3003 | API                | Put your reverse proxy in front of it        |
| 3004 | Engine health      | `GET /health`, this machine only, not public |

Give each web app its own address. Set `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CUSTOMER_URL`, `NEXT_PUBLIC_ADMIN_URL` and
`NEXT_PUBLIC_API_BASE_URL` in all three, so links between them work. On the API set `WEB_URL`, `CUSTOMER_URL`,
`ADMIN_URL` and `API_URL`, and list the three web addresses in `CORS_ORIGINS`.

## Settings files

`APP_ENV` picks the settings file (`libs/application-generic/src/config/load-env.ts`). The API reads it from
`apps/api/`, the engine from `apps/worker/`. Both take the same settings (see `apps/api/.env.example`).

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
