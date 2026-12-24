# Architecture

How the parts fit together. For the exact rules, read the code named in each section.

## The parts

| Part               | Folder          | Port | Job                                                               |
| ------------------ | --------------- | ---- | ----------------------------------------------------------------- |
| Website            | `apps/web`      | 3000 | Public pages                                                      |
| Customer dashboard | `apps/customer` | 3001 | Campaigns, contacts, inboxes, replies, settings                   |
| Admin dashboard    | `apps/admin`    | 3002 | Staff view across all workspaces                                  |
| API                | `apps/api`      | 3003 | REST API (NestJS on Fastify). Never sends email itself            |
| Engine             | `apps/worker`   | 3004 | Background jobs: scheduling, sending, reading mail, finding leads |

Shared code: `libs/application-generic` (all backend logic, used by the API and the engine), `libs/dal` (database schema,
migrations, Prisma client), `libs/ui` (shared UI for the three web apps), `libs/testing` (fake mail readers and
senders). Apps never import each other.

The three web apps talk only to the API. The API listens on `127.0.0.1:3003` (`API_PORT`) and serves every route
under `/api/v1`; only `/health` and the Google and Microsoft mailbox callbacks sit outside it. In production it is reached
through the reverse proxy at `https://api.<your domain>/api/v1`. The API and the engine share PostgreSQL (data) and Valkey (BullMQ queues,
short-lived locks, rate limit counters). Port 3004 is only a health check (`GET /health`, this machine only).

## Multi-tenancy

Everything a customer owns belongs to a **workspace** and carries a `workspaceId`.

- The database client (`libs/dal/src/tenancy.ts`) refuses any query on a customer table that does not pin one
  workspace. Raw SQL skips that guard, so it always filters by `"workspaceId"`.
- Work that really spans workspaces (the scheduler, nightly health checks, staff views) runs inside
  `acrossWorkspaces('reason', ...)` and nowhere else.
- The API takes the workspace from the session, never from the URL or the body. An id in a request is loaded together
  with the workspace, so "not found" and "not yours" give the same 404.
- Roles inside a workspace: `owner`, `admin`, `member`. Members read; owners and admins change things.

## Queues and the engine

Work is queued in BullMQ (Valkey). Every job is idempotent, so a retry or a crash never repeats an effect.

The engine is one program whose parts are chosen by `ENGINE_ROLES` (a comma list), so they can run in one process or be
split across machines with no code change:

| Role        | Does                                                                                           |
| ----------- | ---------------------------------------------------------------------------------------------- |
| `scheduler` | Repeating jobs: plan campaigns (every 15 min), plan mail reads (every 15 min), health, cleanup |
| `sender`    | The only code that talks to mail providers: sends email and reads new mail                     |
| `worker`    | Everything else: reply handling, lead finding, labelling replies, bounce causes                |

One mailbox is handled by one engine at a time through a short **lease** kept in Valkey, so two engines never send from
or read the same inbox together.

## Rules that shape the code

- **Reserve, then send.** Each email is written to the database under a unique key first. A retry or a restart finds
  the reservation and cannot send the same step twice.
- **Pure logic is separate** from code that touches the database or a provider, so the rules can be unit tested.
- **Numbers have names** (`libs/application-generic/src/sending/limits.ts`), never inline.
- **No secret or full email body** reaches a log or an error. Logs are JSON with ids only.
- **Switches:** `SENDING_DISABLED` stops all campaign sending and `PAID_CALLS_DISABLED` stops every call to a lead or AI
  provider. Both default to `true` in the example settings, so a fresh install sends nothing until you turn them off.

## Where to read more

- Sending, inboxes, campaigns, replies: [sending.md](sending.md)
- Finding and checking people, your own provider keys: [leads.md](leads.md)
- Keys, sign-in, rate limits, staff access: [security.md](security.md)
- Running on a server: [deploy.md](deploy.md)
