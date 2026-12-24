# Leadoko

**Cold email software for small teams.** You connect your own Gmail or Outlook inboxes and describe who you want to reach, for example _"independent gyms in Denver"_. Leadoko finds the companies and the right person at each one, checks every email address, sends the campaign and its follow-ups from your inboxes, and shows you only the replies from people who want to talk.

It is a full product, not a demo: a public website, a customer dashboard, an admin dashboard for staff, a REST API and a background engine that sends and reads email.

![Leadoko website](docs/screenshots/website-home.png)

## What it does

- **Finds the right people.** You write a short brief in plain words. Leadoko turns it into a search, finds matching companies, picks the right person at each one and verifies every address before anything is sent.
- **Sends from your own inboxes.** Google Workspace, Gmail, Microsoft 365, Outlook, or many inboxes at once from a CSV file. Whole-company connect lets an admin approve every inbox in one step.
- **Campaigns with follow-ups.** One first email and up to three follow-ups, sent on weekdays inside working hours in each person's own time zone, with random gaps between emails.
- **Keeps inboxes safe.** New inboxes start slowly and send a little more each day. There are daily limits per inbox, at most one new person per company per day, and automatic pauses when bounces rise or a domain's DNS records fail.
- **Reads the replies.** Every reply, bounce and opt-out is read and sorted. Sending to a person stops the moment they answer. The interested replies land in one place.
- **Teams and billing.** Workspaces with owners, admins and members; invites by email; monthly plans with Stripe; invoices.
- **Admin dashboard.** Staff see every workspace, inbox, domain, campaign, background job and failure, plus provider credits and a full audit log.

## Screenshots

|                                                                                                                     |                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| ![Features](docs/screenshots/website-features.png) Website: features                                                | ![Pricing](docs/screenshots/website-pricing.png) Website: pricing                                                              |
| ![New campaign](docs/screenshots/dashboard-new-campaign.png) Dashboard: start a campaign by describing who to reach | ![Connect an inbox](docs/screenshots/dashboard-connect-inbox.png) Dashboard: connect Google, Microsoft or many inboxes at once |
| ![Interested replies](docs/screenshots/dashboard-interested.png) Dashboard: interested replies                      | ![Email accounts](docs/screenshots/dashboard-email-accounts.png) Dashboard: email accounts, with search and filters            |
| ![Contacts](docs/screenshots/dashboard-contacts.png) Dashboard: contacts and the do-not-contact list                | ![Team](docs/screenshots/dashboard-team.png) Dashboard: team and invites                                                       |
| ![Admin today](docs/screenshots/admin-today.png) Admin: today at a glance                                           | ![Admin jobs](docs/screenshots/admin-jobs.png) Admin: background jobs and failures                                             |

## How it is built

```
      Website (Next.js)       Customer dashboard (Next.js)       Admin dashboard (Next.js)
            :3000                        :3001                              :3002
               \                           |                                /
                \________________ REST API (NestJS + Fastify) :3003 _______/
                                           |
                  PostgreSQL (Prisma)  ────┼────  Valkey / Redis (BullMQ queues)
                                           |
        Engine (NestJS worker, health check on :3004): scheduler, sender, reply reader, lead finding
                                           |
            Gmail API · Microsoft Graph · IMAP/SMTP · Stripe · lead and verification providers
```

| Area     | Technology                                                                                 |
| -------- | ------------------------------------------------------------------------------------------ |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, TanStack Query, motion      |
| Backend  | NestJS 12 on Fastify, TypeScript (ES modules), zod validation, Swagger docs                |
| Data     | PostgreSQL 18 with Prisma 7, Valkey (Redis-compatible) with BullMQ queues                  |
| Auth     | Passwordless sign-in by emailed link (Better Auth), Google and Microsoft OAuth for inboxes |
| Payments | Stripe subscriptions and webhooks                                                          |
| Tooling  | pnpm workspaces, Nx, Biome (lint and format), Vitest (unit and end-to-end tests), Husky    |

Some engineering points worth a look:

- **Multi-tenant by design.** Every customer table carries a `workspaceId`, and the database client refuses any query that does not pin one workspace ([libs/dal](libs/dal)).
- **Never emails a person twice.** Each campaign email is reserved in the database before it is sent, so a retry or a crash cannot send the same step again ([docs/sending.md](docs/sending.md)).
- **Secure by default.** Mailbox tokens are encrypted with AES-256-GCM, every public route is rate limited, webhooks are signature-checked, outgoing requests are protected against SSRF, and staff access to a workspace is audited.
- **One API process, one engine process.** The engine's parts (scheduler, sender, worker) are chosen by a setting, so they can be split across machines without code changes.
- **Tested.** About 780 unit tests, plus about 245 end-to-end tests that run the real API against a real test database.

## Run it on your computer

These steps work on macOS, Linux and Windows (WSL).

### 1. Install the tools

- **Node.js 24 or newer**: [nodejs.org](https://nodejs.org)
- **pnpm**: run `corepack enable` (it comes with Node.js)
- **PostgreSQL 18** and **Valkey 8** (or Redis 7). The easiest way is Docker:

```bash
docker run -d --name leadoko-postgres -e POSTGRES_HOST_AUTH_METHOD=trust -p 5432:5432 postgres:18
docker run -d --name leadoko-valkey -p 6380:6379 valkey/valkey:8
docker exec leadoko-postgres createdb -U postgres leadoko_dev
```

If you install them another way, create an empty database called `leadoko_dev` and run Valkey or Redis on port 6380 (or change `VALKEY_URL` in step 3).

### 2. Get the code and install packages

```bash
git clone https://github.com/themazharhussain/leadoko.git
cd leadoko
pnpm install
```

### 3. Create the settings files

```bash
cp apps/api/.env.example apps/api/.env.local
cp apps/worker/.env.example apps/worker/.env.local
cp apps/web/.env.example apps/web/.env.local
cp apps/customer/.env.example apps/customer/.env.local
cp apps/admin/.env.example apps/admin/.env.local
```

Then fill in a few values:

- **`apps/api/.env.local` and `apps/worker/.env.local`:** set the three secrets. Run `openssl rand -base64 32` once for each one and paste in a different result each time:

  ```
  LINK_SIGNING_SECRET=...
  MAILBOX_ENCRYPTION_KEY=...
  BETTER_AUTH_SECRET=...
  ```

  Use the same three values in both files. Everything else already works for a local run. Sending to prospects and paid lookups are switched off by default (`SENDING_DISABLED=true`, `PAID_CALLS_DISABLED=true`).

- **`apps/web/.env.local`, `apps/customer/.env.local` and `apps/admin/.env.local`:** set

  ```
  NEXT_PUBLIC_API_BASE_URL=http://localhost:3003/api/v1
  ```

### 4. Create the database tables

```bash
DATABASE_URL=postgresql://postgres@127.0.0.1:5432/leadoko_dev pnpm --filter @leadoko/dal db:migrate:deploy
```

### 5. Start everything

```bash
pnpm dev
```

This starts all five parts. Open:

| What               | Address                      |
| ------------------ | ---------------------------- |
| Website            | http://localhost:3000        |
| Customer dashboard | http://localhost:3001        |
| Admin dashboard    | http://localhost:3002        |
| API docs (Swagger) | http://localhost:3003/docs   |
| Engine health      | http://127.0.0.1:3004/health |

### 6. Sign in

There are no passwords. Go to http://localhost:3001/signup and enter a name and any email address. Locally no email is sent: the sign-in link is printed in the terminal where `pnpm dev` runs. Look for a line containing `magic-link/verify?token=` and open that link in your browser.

To open the **admin dashboard**, give your account the staff role (the script asks you to type `yes`), then sign in again:

```bash
pnpm --filter @leadoko/api script make-super-admin you@example.com
```

### If something goes wrong

- **The API stops at startup with "Invalid configuration".** It lists each setting that is missing or wrong. Usually one of the three secrets is empty, or two of them are the same.
- **`ECONNREFUSED` on port 5432 or 6380.** PostgreSQL or Valkey is not running. Check with `docker ps`.
- **"table does not exist".** Run step 4 again.
- **`pnpm dev` fails with a file watcher limit (Linux).** Raise it with `sudo sysctl fs.inotify.max_user_watches=524288`, or run the production builds instead: `pnpm build`, then `pnpm --filter @leadoko/web exec next start -p 3000` (and the same for `customer` on 3001 and `admin` on 3002), `cd apps/api && node dist/src/main.js` for the API, and `cd apps/worker && node dist/main.js` for the engine.
- **Microsoft, whole-company Google or billing do not show.** Each switches on only when all of its settings are filled in `apps/api/.env.local` (a Microsoft app, a Google service account, Stripe keys). They are optional for trying the app.

## Checks

```bash
pnpm lint         # Biome: lint, format and import order (pnpm lint:fix applies safe fixes)
pnpm typecheck    # every app and library
pnpm test         # unit tests
pnpm test:e2e     # the real API against a test database (needs PostgreSQL and Valkey)
pnpm build        # production builds of every app
```

Nx caches results, so a second run only redoes what changed.

## Project layout

A pnpm workspace run with [Nx](https://nx.dev): apps in `apps/`, shared code in `libs/`.

| Folder                     | What it is                                                                                     | Port |
| -------------------------- | ---------------------------------------------------------------------------------------------- | ---- |
| `apps/web`                 | Public website: home page, pricing, legal pages                                                | 3000 |
| `apps/customer`            | Customer dashboard: sign up, campaigns, contacts, email accounts, replies, settings            | 3001 |
| `apps/admin`               | Admin dashboard for staff                                                                      | 3002 |
| `apps/api`                 | REST API, plus admin scripts and the end-to-end tests                                          | 3003 |
| `apps/worker`              | Background engine: scheduling, sending, reading mail, finding leads (health check)             | 3004 |
| `libs/application-generic` | All backend logic, shared by the API and the engine                                            |      |
| `libs/dal`                 | Database schema, migrations, the Prisma client and the workspace guard                         |      |
| `libs/ui`                  | Shared UI kit, sign-in, hooks, helpers and design tokens for the three web apps                |      |
| `libs/testing`             | Fake mail readers and senders for tests                                                        |      |
| `docs/`                    | How each part works: connecting inboxes, sending, reading replies, campaigns, billing, deploys |      |

## Deploying

- **API and engine:** see [docs/deploy.md](docs/deploy.md) (PM2 with `ecosystem.config.cjs`).
- **Web apps:** any Next.js host. Give each app its own address and set `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CUSTOMER_URL` and `NEXT_PUBLIC_ADMIN_URL` in all three, so links between them work. On the API, set `WEB_URL`, `CUSTOMER_URL` and `ADMIN_URL`, and list all three in `CORS_ORIGINS`.

## Learn more

The [docs](docs) folder explains each part in plain words: [connecting inboxes](docs/connect.md), [sending](docs/sending.md), [campaigns](docs/campaigns.md), [reading replies](docs/reading.md), [billing](docs/billing.md), [admin](docs/admin.md) and [deploying](docs/deploy.md).
