# Leadoko

Leadoko finds the right people for a business, emails them every working day from the business's own email accounts, and only bothers the owner when someone replies with interest. It warms up new email accounts, runs campaigns with follow-ups, reads replies and bounces, and has an admin dashboard for staff.

## Layout

A pnpm workspace run with [Nx](https://nx.dev): deployable apps in `apps/`, shared code in `libs/`.

| Folder                     | Package                        | What                                                                                          | Port |
| -------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------- | ---- |
| `apps/web`                 | `@leadoko/web`                 | Public website: home page, pricing, legal pages (Next.js)                                     | 3000 |
| `apps/customer`            | `@leadoko/customer`            | Customer dashboard: sign in, sign up, campaigns, contacts, email accounts, settings (Next.js) | 3002 |
| `apps/admin`               | `@leadoko/admin`               | Admin dashboard for Leadoko staff (Next.js)                                                   | 3003 |
| `apps/api`                 | `@leadoko/api`                 | REST API (NestJS on Fastify), plus scripts and end-to-end tests                               | 3001 |
| `apps/worker`              | `@leadoko/worker`              | Background engine: scheduling, sending, reading mail, lead finding (NestJS)                   |      |
| `libs/application-generic` | `@leadoko/application-generic` | All backend logic, shared by the api and the worker                                           |      |
| `libs/dal`                 | `@leadoko/dal`                 | PostgreSQL schema and migrations, the Prisma client and the tenancy guard                     |      |
| `libs/ui`                  | `@leadoko/ui`                  | UI kit, sign-in, hooks, helpers and design tokens, shared by the three web apps               |      |
| `libs/testing`             | `@leadoko/testing`             | Fake mail readers and senders for tests                                                       |      |
| `docs/`                    |                                | How each part works: sending, reading, warm-up, billing, deploys                              |      |

Stack: Next.js 16, React 19, Tailwind CSS 4, TanStack Query · NestJS on Fastify, PostgreSQL 18 (Prisma), Valkey with BullMQ, Better Auth · Biome, Vitest, TypeScript.

## Requirements

- Node.js 24 or newer
- pnpm 12 (`corepack enable`, or `npm install -g pnpm`)
- For the api and worker: PostgreSQL 18 and Valkey (or Redis)

## Setup

```bash
pnpm install
```

Each app reads its own settings file. Copy the examples and fill them in:

```bash
cp apps/api/.env.example apps/api/.env.local          # DATABASE_URL, VALKEY_URL and the secrets (openssl rand -base64 32)
cp apps/worker/.env.example apps/worker/.env.local    # the same settings as the api
cp apps/web/.env.example apps/web/.env.local
cp apps/customer/.env.example apps/customer/.env.local
cp apps/admin/.env.example apps/admin/.env.local
```

Create the local database and its tables (PostgreSQL 18 on your machine, `DATABASE_URL` pointing at it):

```bash
DATABASE_URL=postgresql://postgres@127.0.0.1:5432/leadoko_dev pnpm --filter @leadoko/dal db:migrate:deploy
```

The api and worker check every setting at startup and stop with a list of anything missing. Sending and paid API calls are off by default (`SENDING_DISABLED`, `PAID_CALLS_DISABLED`).

The web apps work without the api: with `NEXT_PUBLIC_API_BASE_URL` empty, every screen uses built-in example data. To use the real api, set it to `http://localhost:3001/api/v1` in the three web apps' `.env.local`.

## Run

```bash
pnpm dev              # everything: the three web apps, the api and the worker
pnpm dev:web          # one app at a time: dev:web, dev:customer, dev:admin, dev:api, dev:worker
```

`dev:api` and `dev:worker` build `libs/application-generic` first and rebuild it on every change.

## Checks

```bash
pnpm typecheck        # every app and library
pnpm lint             # Biome: lint, format and import order (pnpm lint:fix applies safe fixes)
pnpm test             # unit tests
pnpm test:e2e         # the real api against a test database (needs PostgreSQL and Valkey)
pnpm build            # production builds of every app
```

Nx caches results, so a second run only redoes what changed.

## Deploying

- api and worker: [docs/deploy.md](docs/deploy.md) (PM2, `ecosystem.config.cjs`).
- Web apps: any Next.js host. Give each one its own address, and set `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CUSTOMER_URL` and `NEXT_PUBLIC_ADMIN_URL` in all three so links between them work. On the api, set `WEB_URL`, `CUSTOMER_URL`, `ADMIN_URL` and list all three in `CORS_ORIGINS`.

## More

- Backend rules and architecture: [apps/api/CLAUDE.md](apps/api/CLAUDE.md)
- Database: [libs/dal/CLAUDE.md](libs/dal/CLAUDE.md)
- Frontend rules: [libs/ui/CLAUDE.md](libs/ui/CLAUDE.md)
- Until every endpoint is wired up, frontend services fall back to example data. Search for `TODO: Apply api here` to find them.
