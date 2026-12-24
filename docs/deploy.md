# Deploying the backend

The same steps for the dev server and production. Only the settings file differs.

## Settings

`APP_ENV` picks the settings file (`libs/application-generic/src/config/load-env.ts`). Nothing set means `.env.local`.
The api reads it from `apps/api/` and the worker from `apps/worker/`; both take the same settings
(`apps/api/.env.example`).

| `APP_ENV`    | File               | Where                                                  |
| ------------ | ------------------ | ------------------------------------------------------ |
| not set      | `.env.local`       | your laptop                                            |
| `dev`        | `.env.development` | the dev server, or a laptop: `APP_ENV=dev pnpm ...`    |
| `production` | `.env.production`  | production, or a laptop: `APP_ENV=production pnpm ...` |

On a laptop, start the api and worker with the file you want (each app has the same three commands):

```
pnpm --filter @leadoko/api start:local         # .env.local, rebuilds on every change
pnpm --filter @leadoko/api start:dev           # .env.development (the dev database)
pnpm --filter @leadoko/api start:production    # .env.production: real customers' data, for debugging only
```

`pnpm dev:api` and `pnpm dev:worker` from the repo root do the same as `start:local`, and build the shared library
first.

All three can sit on one laptop. On a server, set `APP_ENV` once in the server's shell profile
(`export APP_ENV=production`) so `pnpm` commands read the right file, and PM2 sets it from
`ecosystem.config.cjs --env production`. Settings PM2 or the shell already give the process win over the file. The app
checks every setting at startup and stops with a list of anything missing.

### Laptop-only settings

`MAIL_ALLOW_PRIVATE_HOSTS` and `MAIL_TLS_INSECURE` exist only for the local mail sandbox (docs/sandbox.md). Leave
both out of `.env.development` and `.env.production`, or set them to `false`. Production ignores them anyway
(`libs/application-generic/src/mailboxes/imap/mail-host-rules.ts`): mailboxes there never reach a server on our own network and always have
their certificate checked.

## First deploy

```
pnpm install --frozen-lockfile
pnpm build:api && pnpm build:worker
pnpm --filter @leadoko/dal db:migrate:status
pnpm --filter @leadoko/dal db:migrate:deploy       # creates every table on a new database
pm2 start ecosystem.config.cjs --env production   # or --env dev on the dev server
pm2 save
```

## Every later deploy

```
pnpm install --frozen-lockfile
pnpm build:api && pnpm build:worker
pnpm --filter @leadoko/dal db:migrate:status
pnpm --filter @leadoko/dal db:migrate:deploy       # before restarting, so new code finds the tables it expects
pm2 reload ecosystem.config.cjs --env production  # or --env dev
```

New indexes on large tables are built before the deploy that needs them (`CREATE INDEX CONCURRENTLY` in its own migration) (apps/api/CLAUDE.md, Deploy and rollback).

## Making the first super admin

```
pnpm --filter @leadoko/api script make-super-admin person@example.com
```
