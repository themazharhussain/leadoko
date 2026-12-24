# Leadoko

**Free cold email software for small teams.** You connect your own Gmail or Outlook inboxes and describe who you want to reach, for example _"independent gyms in Denver"_. Leadoko finds the companies and the right person at each one, checks every email address, sends the campaign and its follow-ups from your inboxes, and shows you only the replies from people who want to talk.

Leadoko is free to run. There are no plans, trials or invoices: each person brings their own Hunter, Anthropic and MillionVerifier keys and pays those providers directly. It is a full product, not a demo: a public website, a customer dashboard, an admin dashboard for staff, a REST API and a background engine that sends and reads email.

![Leadoko website](docs/screenshots/website-home.png)

## What it does

- **Finds the right people.** You write a short brief in plain words. Leadoko turns it into a search, finds matching companies, picks the right person at each one and verifies every address before anything is sent.
- **Sends from your own inboxes.** Google Workspace, Gmail, Microsoft 365, Outlook, or many inboxes at once from a CSV file. Whole-company connect lets an admin approve every inbox in one step.
- **Campaigns with follow-ups.** One first email and up to three follow-ups, sent on weekdays inside working hours in each person's own time zone, with random gaps between emails.
- **Keeps inboxes safe.** New inboxes start slowly and send a little more each day. There are daily limits per inbox, at most one new person per company per day, and automatic pauses when bounces rise or a domain's DNS records fail.
- **Reads the replies.** Every reply, bounce and opt-out is read and sorted. Sending to a person stops the moment they answer. The interested replies land in one place.
- **Your own keys.** Add your Hunter, Anthropic and MillionVerifier keys in Settings. They are stored encrypted, shown only as the last 4 characters, and editable by owners and admins only.
- **Teams.** Workspaces with owners, admins and members; invites by email.
- **Admin dashboard.** Staff see every workspace, inbox, domain, campaign, background job and failure, plus what each workspace's keys spent and a full audit log.

## Screenshots

|                                                                                                                     |                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| ![Features](docs/screenshots/website-features.png) Website: features                                                | ![Admin today](docs/screenshots/admin-today.png) Admin: today at a glance                                                      |
| ![New campaign](docs/screenshots/dashboard-new-campaign.png) Dashboard: start a campaign by describing who to reach | ![Connect an inbox](docs/screenshots/dashboard-connect-inbox.png) Dashboard: connect Google, Microsoft or many inboxes at once |
| ![Interested replies](docs/screenshots/dashboard-interested.png) Dashboard: interested replies                      | ![Email accounts](docs/screenshots/dashboard-email-accounts.png) Dashboard: email accounts, with search and filters            |
| ![Contacts](docs/screenshots/dashboard-contacts.png) Dashboard: contacts and the do-not-contact list                | ![Team](docs/screenshots/dashboard-team.png) Dashboard: team and invites                                                       |
| ![Admin jobs](docs/screenshots/admin-jobs.png) Admin: background jobs and failures                                  | ![API keys](docs/screenshots/dashboard-api-keys.png) Dashboard: bring your own Hunter, MillionVerifier and Anthropic keys      |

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
            Gmail API · Microsoft Graph · IMAP/SMTP · Hunter · MillionVerifier · Anthropic
```

| Area     | Technology                                                                                 |
| -------- | ------------------------------------------------------------------------------------------ |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, TanStack Query, motion      |
| Backend  | NestJS 12 on Fastify, TypeScript (ES modules), zod validation, Swagger docs                |
| Data     | PostgreSQL 18 with Prisma 7, Valkey (Redis-compatible) with BullMQ queues                  |
| Auth     | Passwordless sign-in by emailed link (Better Auth), Google and Microsoft OAuth for inboxes |
| Tooling  | pnpm workspaces, Nx, Biome (lint and format), Vitest (unit and end-to-end tests), Husky    |

Some engineering points worth a look:

- **Multi-tenant by design.** Every customer table carries a `workspaceId`, and the database client refuses any query that does not pin one workspace ([libs/dal](libs/dal)).
- **Never emails a person twice.** Each campaign email is reserved in the database before it is sent, so a retry or a crash cannot send the same step again ([docs/sending.md](docs/sending.md)).
- **Secure by default.** Mailbox logins and your provider keys are encrypted with AES-256-GCM, every public route is rate limited, outgoing requests are protected against SSRF, and staff access to a workspace is audited.
- **One API process, one engine process.** The engine's parts (scheduler, sender, worker) are chosen by a setting, so they can be split across machines without code changes.
- **Tested.** About 780 unit tests, plus about 245 end-to-end tests that run the real API against a real test database.

## Run it on your computer

These steps work on macOS, Linux and Windows (WSL). Leadoko is free: you only need your own provider keys to use the lead-finding features.

### 1. Install

- **Node.js 24 or newer**: [nodejs.org](https://nodejs.org)
- **pnpm**: run `corepack enable` (it comes with Node.js)
- **Docker**: [docker.com](https://www.docker.com/products/docker-desktop) (it runs PostgreSQL and Valkey for you)

### 2. Run these commands

```bash
git clone https://github.com/themazharhussain/leadoko.git
cd leadoko
pnpm install
docker compose up -d     # PostgreSQL 18 and Valkey, with data kept between restarts
pnpm setup:local         # creates the settings files, makes the secrets, creates the database tables
pnpm dev                 # starts all five parts
```

`pnpm setup:local` is safe to run again: it never overwrites a settings file that exists. Add `--dry-run` to see what
it would do first. It never prints your secrets.

### 3. Open the apps

| What               | Address                      |
| ------------------ | ---------------------------- |
| Website            | http://localhost:3000        |
| Customer dashboard | http://localhost:3001        |
| Admin dashboard    | http://localhost:3002        |
| API                | http://localhost:3003/api/v1 |
| API health         | http://localhost:3003/health |
| API docs (Swagger) | http://localhost:3003/docs   |
| Engine health      | http://127.0.0.1:3004/health |

The API listens on `127.0.0.1:3003` only (not on your network). Every route lives under `/api/v1`, for example
`http://localhost:3003/api/v1/sign-in/link`. Three fixed addresses sit outside that prefix: `/health` and the Google and
Microsoft mailbox callbacks (`/mailboxes/google/callback`, `/mailboxes/microsoft/callback`). The web apps find the API
through `NEXT_PUBLIC_API_BASE_URL` (`http://localhost:3003/api/v1` locally). The docs page needs `SWAGGER_ENABLED=true`,
which `pnpm setup:local` sets; production never serves it.

### 4. Sign in

There are no passwords. Go to http://localhost:3001/signup and enter a name and any email address. Locally no email is
sent: the sign-in link is printed in the terminal where `pnpm dev` runs. Look for a line containing
`magic-link/verify?token=` and open that link in your browser.

To open the **admin dashboard**, give your account the staff role (the script asks you to type `yes`), then sign in again:

```bash
pnpm --filter @leadoko/api script make-super-admin you@example.com
```

### 5. Add your own keys

In the customer dashboard open **Settings, API keys** and paste:

| Key             | Used for                                                  |
| --------------- | --------------------------------------------------------- |
| Hunter          | finding companies and the people at them                  |
| Anthropic       | writing, scoring companies and sorting replies            |
| MillionVerifier | checking that each email address exists before it is used |

Keys are stored encrypted and only the last 4 characters are ever shown again. Details: [docs/leads.md](docs/leads.md).

Real sending and paid lookups are switched off by default (`SENDING_DISABLED=true`, `PAID_CALLS_DISABLED=true` in
`apps/api/.env.local` and `apps/worker/.env.local`). Set them to `false` and restart when you want them on.

### If something goes wrong

- **The API stops at startup with "Invalid configuration".** It lists each setting that is missing or wrong. Run `pnpm setup:local` again; usually a secret is empty.
- **`ECONNREFUSED` on port 5432 or 6380.** PostgreSQL or Valkey is not running. Run `docker compose up -d` and check `docker compose ps`.
- **"table does not exist".** Run `pnpm setup:local` again.
- **Start over with an empty database.** `docker compose down -v`, then `docker compose up -d` and `pnpm setup:local`.
- **`pnpm dev` fails with a file watcher limit (Linux).** Raise it with `sudo sysctl fs.inotify.max_user_watches=524288`.
- **Microsoft or whole-company Google connect do not show.** Each switches on only when all of its settings are filled in `apps/api/.env.local`. They are optional for trying the app; Google app passwords and other mail providers need nothing.

## Checks

```bash
pnpm lint         # Biome: lint, format and import order (pnpm lint:fix applies safe fixes)
pnpm typecheck    # every app and library
pnpm test         # unit tests
pnpm test:e2e     # the real API against a test database (needs PostgreSQL and Valkey)
pnpm test:setup   # the local setup script
pnpm build        # production builds of every app
```

Nx caches results, so a second run only redoes what changed.

## Project layout

A pnpm workspace run with [Nx](https://nx.dev): apps in `apps/`, shared code in `libs/`.

| Folder                     | What it is                                                                          | Port |
| -------------------------- | ----------------------------------------------------------------------------------- | ---- |
| `apps/web`                 | Public website: home page, features, legal pages                                    | 3000 |
| `apps/customer`            | Customer dashboard: sign up, campaigns, contacts, email accounts, replies, settings | 3001 |
| `apps/admin`               | Admin dashboard for staff                                                           | 3002 |
| `apps/api`                 | REST API, plus admin scripts and the end-to-end tests                               | 3003 |
| `apps/worker`              | Background engine: scheduling, sending, reading mail, finding leads (health check)  | 3004 |
| `libs/application-generic` | All backend logic, shared by the API and the engine                                 |      |
| `libs/dal`                 | Database schema, migrations, the Prisma client and the workspace guard              |      |
| `libs/ui`                  | Shared UI kit, sign-in, hooks, helpers and design tokens for the three web apps     |      |
| `libs/testing`             | Fake mail readers and senders for tests                                             |      |
| `docs/`                    | Short guides: architecture, sending, leads and keys, security, deploying            |      |
| `scripts/`                 | `setup.mjs`, the local setup script behind `pnpm setup:local`                       |      |

## Deploying

Leadoko runs free on one small server (for example Oracle Cloud's Always Free machine) with a domain you own:

```bash
bash deploy/setup-server.sh               # once: Docker, Node 24, pnpm, PM2, Caddy
pnpm setup:production leadoko.example.com # writes the production settings and secrets
bash deploy/deploy.sh                     # builds, creates the tables, turns on HTTPS, starts all five apps
```

[docs/deploy.md](docs/deploy.md) has the DNS records, email setup and every step.

## Learn more

The [docs](docs) folder explains each part in plain words: [architecture](docs/architecture.md), [sending](docs/sending.md), [leads and your own keys](docs/leads.md), [security](docs/security.md) and [deploying](docs/deploy.md).
