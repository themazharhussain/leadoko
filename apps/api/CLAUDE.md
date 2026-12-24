# Leadoko Backend Agent Notes

Covers the backend: `apps/api`, `apps/worker` and the code they share in `libs/application-generic`. Paths below are
from the repo root.

## Purpose

Leadoko finds the right people at the right companies, emails them every working day from the customer's own
inboxes, and hands a reply to a person the moment someone answers.

The backend does four things:

- connects mailboxes (a connected, verified inbox is ready to send)
- finds leads from a customer's brief and checks every address before it is used
- sends campaign emails and follow-ups, spread across ready mailboxes
- reads replies, bounces and opt-outs, and stops sending the moment one arrives

The business rules are in `docs/sending.md` and `docs/leads.md`. When this file and the code disagree with those
docs, ask before choosing one.

Stack: NestJS 12 on Fastify, TypeScript strict, PostgreSQL 18 with Prisma 7 (`libs/dal`), Valkey with BullMQ, Better Auth, PM2.

## Working In This Repo

Before calling any change done:

- `pnpm typecheck` must pass
- `pnpm lint` (Biome: lint, format, import order) must print nothing
- tests that cover the logic you touched must pass (`pnpm --filter @leadoko/application-generic test -- <path>`)
- a change to a route also passes `pnpm test:e2e`: the real api against the `leadoko_test` database
  (`apps/api/e2e`). Unit tests sit next to the code as `*.test.ts`; route tests go in `apps/api/e2e/*.e2e.ts`

Do not:

- do not run `pnpm build`, start the apps, or call localhost as a "did it work" check. The developer runs those
- do not connect to any shared database or queue. Local only, and never write to dev or production data
- do not send real email from local or dev except to our own test mailboxes
- do not commit or push unless asked. Never commit a secret, a key file or `.env.local`

Every new environment variable goes in the `.env.example` of each app that reads it (`apps/api`, `apps/worker`, or
both) in the same change, empty if it is a secret, with a one-line comment saying what it is for.

### Deploy and rollback compatibility

During a deploy the old and new release run side by side, and a rollback must keep working on data the new release
wrote. So:

- add before you remove. A new field is optional or has a default; a rename is: add the new field, write both,
  backfill, switch readers, and remove the old field in a later release. Never in one deploy
- queued BullMQ jobs are old producers too. A job handler must accept the payload shape the previous release
  enqueued
- a new enum value gets a tolerant reader deployed before anything writes it
- index changes on large tables are built ahead of the deploy that needs them (`CREATE INDEX CONCURRENTLY`)
- a change to existing data is a migration (see Migrations And Scripts below)

## Migrations And Scripts

Ask: **would every copy of the database need this, whoever runs it?** Yes → migration. No, it depends on a person's
choice (which email, which mailbox) → script.

|         | Migration (`libs/dal/prisma/migrations/`)                                                                    | Script (`apps/api/scripts/`)                                                         |
| ------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| What    | a change every database must get exactly once: a new table or column, a backfill, a rename, old rows deleted | a task a person runs by hand when they choose: make a super admin, send a test email |
| Example | "every mailbox gets `dailyLimit` 40"                                                                         | "make admin@example.com a super admin"                                               |
| Runs    | once per database; Prisma records it in `_prisma_migrations`                                                 | whenever needed, as often as needed, with different inputs                           |
| Create  | edit `schema.prisma`, then `pnpm --filter @leadoko/dal db:migrate:create <what_it_does>`; add data SQL to it | a new `apps/api/scripts/<name>.ts` with a `// Script:` line; no package.json change  |
| Run     | `pnpm --filter @leadoko/dal db:migrate:status` first, then `db:migrate:deploy`                               | `pnpm --filter @leadoko/api script <name>`                                           |

Rules for both:

- migrations use Prisma Migrate's own commands (libs/dal/CLAUDE.md, Migrations), with no code of ours around them:
  always run `db:migrate:status` before `db:migrate:deploy`. `db:migrate:create` runs against your own local database
  only; review the SQL it writes before committing it
- every script shows the database name and what it will change, then asks "Type yes to continue" through
  `libs/application-generic/src/cli/ask-to-continue.ts`; anything but "yes" changes nothing (`--yes` answers for you, for automation)
- safe to run twice, and no multi-document transactions (Code Style)
- migrations only go forward. A rollback works because every change follows add before remove (Deploy and rollback
  compatibility), never because a migration is undone
- a migration never depends on a person's input or on the current date; a script never changes data every database
  needs
- scripts run from the build (`apps/api/dist/scripts/`, made by `pnpm build:api` or `pnpm dev:api`) and import
  shared code from `@leadoko/application-generic/...`
- a committed migration is never edited: a mistake is fixed by the next migration
- both write to whatever `DATABASE_URL` points at. Ask before running `db:migrate:deploy` or answering "yes" to a
  script against any database that is not your own local one

## System Shape

One backend, started as two apps: `api` and `worker` (the worker process is also called the engine). Same code, two
entry points:

```
apps/api/src/main.ts               the api: dashboard, connect mailboxes, briefs, campaigns, tracking and unsubscribe links
apps/worker/src/main.ts            the engine: background work; ENGINE_ROLES picks which parts it runs: scheduler, sender, worker
libs/application-generic/src/      all the real code, shared by both: config, db, queues, crypto, notify, providers, one folder per domain
libs/testing/src/                  fake mail readers and senders for tests
```

The apps import shared code as `@leadoko/application-generic/<folder>/<file>`. Inside the library, files import each
other with relative paths.

- the two entry points only wire things together. Business logic lives in `libs/application-generic`, so the engine can be split into
  more processes later by changing `ENGINE_ROLES`, not code
- the **scheduler** only decides what is due and enqueues it. It never sends, never calls a paid provider. It holds
  a leader lock in Valkey, so a second engine never runs the morning preparation twice
- the **sender** is the only code that talks to Gmail, Microsoft Graph or IMAP/SMTP. A mailbox is used only by the
  engine holding its lease; a send without the lease is refused
- the **worker** does lead finding, verification, AI work, reply classification and nightly health
- every cross-module step goes through a queue, even inside one process. Modules never call each other's services to
  do the other's work
- optimise for many small engines, not one large one

## Libraries

AI models tend to write code for library versions a year or more old. Old APIs compile less often than you would
think and fail in subtle ways when they do, so:

- **a new library is installed at its latest stable version** (`npm view <name> version`). Never a beta, alpha or
  release candidate, and never an older major because that is the one you remember
- before writing code against a library, check the version in `package.json` and use that version's API and docs.
  Never write from memory of an older major (zod 3, Prisma 6, BullMQ 5, Anthropic SDK 0.x, NestJS 11)
- if a library is deprecated, unmaintained or has no release in over a year, say so and suggest the replacement
  instead of installing it
- prefer a small focused package over a huge one (`@googleapis/gmail`, not `googleapis`), and plain `fetch` over a
  wrapper that adds nothing
- versions are pinned exactly in `package.json` (no `^` or `~`), so nothing changes without a commit
- a new library is a decision: say what it is for and why existing code or the standard library is not enough

Current stack (October 2026): Node 24 LTS, NestJS 12, Fastify 5, Prisma 7 with PostgreSQL 18, BullMQ 6 with ioredis 6 (Valkey),
Better Auth 1.7, zod 4, pino 10, Sentry 11, Anthropic SDK 1.x, MSAL Node 7, imapflow 2, nodemailer 10,
Biome 2, Vitest 5, TypeScript 7.

## Security And Compliance Invariants

Google and Microsoft give us access to people's mailboxes. A change that breaks one of these is a broken promise in
our privacy policy and can cost us the OAuth verification. Treat them as constraints on every change.

### Describe the invariant, never the gap

A comment, commit message or doc says what the code guarantees ("every read is scoped by `workspaceId`"), never what
used to be possible. A security fix ships with a normal commit subject naming what the code now does.

### Access control: the rule that is easiest to get wrong

**Mailboxes, briefs, leads, campaigns and replies belong to the workspace, not to the member who created them.**

- every customer table has `workspaceId`, and the database client's tenancy guard (`libs/dal/src/tenancy.ts`)
  refuses a query on it that does not pin one workspace. Raw SQL skips the guard, so it always filters by
  `"workspaceId"`. Work that truly spans
  workspaces (scheduler, nightly health) runs inside `acrossWorkspaces('reason', ...)`, never anywhere else
- the controller takes the workspace from the session, never from the URL or body. A member of two workspaces sends
  the active workspace id, which is checked against their membership
- an id in the request (a campaign, a lead, a mailbox) is loaded with `{ id, workspaceId }` together. Not found and
  not yours both return the same 404
- a reference to another record (a brief's campaign, a campaign's mailboxes) is checked to belong to the same
  workspace before it is saved
- `userId` on a record is attribution only, never an authorization key
- shared tables (`companies`, `people`, `contact_locks`, `mailbox_reputation`) are
  never returned raw to a customer. They are read through the workspace's own records
- deny by default. A missing session, workspace or role means refuse, never "skip the check"
- admin routes need the super_admin platform role (staff sign in with the same emailed link as customers;
  docs/security.md). Hiding a button is not a guard

### Authentication and tokens

- sign-in is an emailed link from Better Auth. No passwords for Leadoko accounts
- every token we mint has one purpose (sign-in, mailbox connect state, unsubscribe, tracking) and is verified against
  that purpose only. A new flow gets a new purpose, never a reused token
- OAuth `state` is single-use, short-lived and bound to the session that started the connect
- secrets (`BETTER_AUTH_SECRET`, `LINK_SIGNING_SECRET`, `MAILBOX_ENCRYPTION_KEY`) are at least 32 bytes and the app
  refuses to boot without them. Never turn that into a warning

### Mailbox secrets and provider keys

- access tokens, refresh tokens and app passwords are sealed with AES-256-GCM through `libs/application-generic/src/crypto` `sealSecret` /
  `openSecret` only, never a cipher called directly. The key is `MAILBOX_ENCRYPTION_KEY`, outside the database
- a secret is opened only inside the sender, only for the call that needs it, and never returned by any API
- disconnecting a mailbox deletes its secret immediately and queues deletion of its stored email data (30 days max)
- we read only what the product needs: replies, bounces and auto-replies to emails we sent.
  Never sync, store or show the rest of a customer's mailbox

### Input that other people see

Anything one person types that we later show to someone else (a workspace name in a sign-in email, a sender name in a
campaign) is injection waiting to happen. Names go through one `cleanDisplayName` helper at every write: no links, no
email addresses, no markup or invisible characters, bounded length. Values from Google, Microsoft or Hunter are
cleaned, not refused.

### Public routes

- a public route is a decision. Method level only, with a one-line comment naming why an anonymous caller needs it
- the only public routes are: auth, OAuth callbacks, unsubscribe, tracking, provider webhooks, health
- unsubscribe and tracking links carry a signed ticket. The destination of a click never travels inside the URL, so
  there is no open redirect
- webhooks verify the signature on the raw body before any state change or logging. A missing secret is a boot error
- every public route and every route that sends mail, calls a paid provider or answers "does this exist?" is rate
  limited

### Errors, logging and data exposure

- an unexpected error answers with one fixed sentence, a stable `code` and the `requestId`. The real error is logged
  against that id. Provider error text is never shown raw to a customer
- known failures are typed codes (`MAILBOX_AUTH_FAILED`, `HUNTER_NO_CREDITS`). The same code is used in logs, Sentry,
  `mailbox_errors` and the customer's message
- logs are JSON (pino) and carry `requestId` or `jobId` plus the ids involved (`workspaceId`, `mailboxId`, `leadId`)
- no token, password, key, full email body, full webhook payload or connection string ever reaches a log, an error or
  Sentry. Log an allow-list of fields
- every `@Body()` has a DTO validated by zod or class-validator. No `any` at a boundary

## Sending Safety

Safety is mailbox-first. Volume grows by adding healthy mailboxes, never by pushing one mailbox harder.

- only `ready` mailboxes send campaigns: connected and verified (sending pauses while the domain's SPF or DMARC fails, the DNS gate)
- a ready mailbox starts slow: 5 campaign emails on its first day, +5 a day, up to 30 (40 once mature)
- per ready mailbox per day: all follow-ups due, then up to 5 new first emails, inside its `dailyLimit`
- campaign hours 08:00–18:00 weekdays in the lead's timezone, random gaps, at least 10 minutes between any two sends
  from one mailbox
- at most one new person per company per day, 2–3 per campaign, and never the same person from two workspaces within
  90 days (`contact_locks`)
- suppressions are checked when a lead is chosen and again immediately before sending
- these numbers live as named constants in `libs/application-generic/src/sending/limits.ts`, with the doc section they come from. Never inline
  them

## Send Outcome Loop

A campaign step is reserved before it is sent, and every reservation is resolved exactly once.

- insert the `sends` row (unique on `campaignId, leadId, step`) first. A duplicate key means another attempt owns it:
  end the job as `skipped_duplicate` and send nothing
- after the provider accepts the message, store its message id and mark it `sent`
- a failure we can prove never reached the provider is released and retried, up to 5 attempts
- a failure that may have reached the provider (timeout after the request was written, unknown error) is never
  retried automatically. A duplicate email to a prospect costs more than a missed one
- the daily counters belong to the reservation, so a lost `sent` stamp can never let a mailbox go over its limit
- a reclaimer resolves reservations nobody answered after a timeout, so a crashed engine never leaves a lead stuck
- a follow-up is never sent early: the job checks the step's due time and reschedules itself if it fired too soon

## Mail Servers Are Dialects

Customers connect any IMAP/SMTP server, and each reads the standards a little differently. A server's quirk may cost
us efficiency, never the mailbox.

- ask in the form most mail clients use. Rare extensions are where the bugs are
- an optional capability degrades to a simpler form; it never fails the mailbox
- one unreadable message costs that message, never the folder
- a fix for one provider must not change another. Add the provider's real reply to the test table and keep it green
- keep the server's own words in `mailbox_errors`; they are often the only clue the customer can act on
- each mailbox stores its sync marker (Gmail `historyId`, Graph `deltaLink`, IMAP `UIDNEXT`) so a reply check reads
  only what is new

## Paid Providers

Leadoko is free: each workspace brings its own Hunter, Anthropic and MillionVerifier keys.

- Hunter, MillionVerifier, Anthropic and Companies House are called only through their client in
  `libs/application-generic/src/providers`, always with the calling workspace's own key
- a key is stored per workspace in `provider_keys`, sealed with `sealSecret` / `openSecret` and the
  `MAILBOX_ENCRYPTION_KEY`, with the workspace and provider as the authenticated context, so a copied ciphertext
  cannot be opened elsewhere. `ProviderKeyStore` is the only code that opens one, inside the call that uses it
- no route, log, error or job payload ever carries a key: a route shows only whether it is set, its last four
  characters, who added it and when. Only owners and admins set, replace or remove one; each change is audited
  without the value. Saving a key checks it with the provider first, and the route is rate limited
- a feature whose key is missing is refused with `HUNTER_KEY_MISSING`, `ANTHROPIC_KEY_MISSING` or
  `MILLIONVERIFIER_KEY_MISSING`; a background job that finds no key ends that piece of work with a reason and never
  retries for it
- what a key paid for is kept for that workspace only: `domain_searches` (Hunter Domain Search) and `email_checks`
  (MillionVerifier). Free Discover data on `companies` stays shared. Valkey caches of paid answers carry the workspace id
- every client writes `usage_ledger` for every paid call, respects `PAID_CALLS_DISABLED` and applies the provider's rate
  limit, counted per workspace because each key is its own account
- a company search counts against the daily search cap (it protects the workspace's own credits) and does not count
  when it finds nothing
- AI output is untrusted input: validate its shape with zod before using it, and never let it choose a recipient,
  a mailbox or an amount

## Readable Code

Code is read far more than it is written, and the next reader may be an AI with no memory of this conversation.
Write so someone new can read a file top to bottom and understand what it does and why.

### Comments say why, never what

The code already says what it does. A comment earns its place only when it explains a reason the code cannot show:
a business rule, a provider quirk, a past bug, or a trade-off.

```ts
// Bad: repeats the code
// loop through mailboxes and skip paused ones
for (const mailbox of mailboxes) { if (mailbox.status === 'paused') continue; ... }

// Bad: an essay
// This function was written because we found that sometimes the providers will return an error even though
// the email was sent, and so we need to handle that case carefully by checking...

// Good: one line, the reason
// A timeout after the request was written may still have delivered, so it is never retried.
if (error.code === 'TIMEOUT_AFTER_WRITE') return markFailed(reserved, 'ambiguous');
```

- one line, as a full sentence. If it needs a paragraph, the explanation belongs in the docs
- put it on the line that would surprise a reader, not on every block
- no comment for code that is obvious from good names
- never leave commented-out code, a changelog in a comment, or a `TODO` without a reason

### Names explain the code

```ts
// Bad
const t = Math.min(3 + 2 * d, 40);
if (r < 0.7) p(m);

// Good
const limit = Math.min(COLD_RAMP_START + COLD_RAMP_STEP * daysReady, COLD_DAILY_LIMIT);
if (bounceRate >= QUARANTINE_BOUNCE_RATE) quarantineMailbox(mailbox, 'bounces_high');
```

- use the words from the docs: `brief`, `slice`, `waitlist`, `ready`, `bounceRate`. One word per idea
- functions are verbs (`reserveSend`, `pickPerson`), booleans read as questions (`isReady`, `hasLease`)
- no abbreviations except well-known ones (`id`, `url`, `dns`)

### Shape of a function

- the happy path reads straight down; the edge cases leave early with `return`
- no nesting deeper than two levels. Pull the inner block into a named function instead
- one function does one thing and stays under ~40 lines; a file stays under 300 lines
- a function takes what it needs and nothing more. Pass `mailboxId`, not the whole request

```ts
export async function sendCampaignStep(job: CampaignSendJob, deps: SendDeps): Promise<void> {
  const reserved = await deps.sends.reserve(job);
  // Another attempt already owns this step, so sending again would email the person twice.
  if (!reserved) return;

  if (await deps.suppressions.blocks(job.workspaceId, job.email)) {
    return deps.sends.markSkipped(reserved.id, 'suppressed');
  }

  const messageId = await deps.mailbox.send(job.mailboxId, reserved.message);
  await deps.sends.markSent(reserved.id, messageId);
}
```

### Shape of a file

- one topic per file, named after it (`daily-target.ts`, `reserve-send.ts`)
- order: imports, named constants, types, the exported function(s), then private helpers
- pure business logic and the code that touches the database or a provider live in separate files, so the logic is
  tested without mocks

## Code Style

- numbers have names (`COLD_DAILY_LIMIT`, `QUARANTINE_BOUNCE_RATE`), matching the words in the docs
- business rules are pure functions with no database or network, tested directly (cold ramp, daily plan, credits, reply
  classification, choosing the person)
- one of everything. Search before writing a helper; extend it rather than fork it
- the database enforces what it can (unique indexes, required fields) instead of trusting the code
- **no multi-row transactions.** A change that spans records is: reserve first with a unique key, then one atomic
  conditional update (e.g. take credits only where enough remain), and a reclaimer finishes or walks back any step a
  crash left half-done. It keeps every step safe to retry and every lock short. Better Auth's Prisma adapter runs with
  transactions off
- the database: libs/dal/CLAUDE.md (ids, the tenancy guard, json columns)
- `type` over `interface`; no `any`; no default exports outside Nest modules
- the project is ES modules (NestJS 12 ships only as ESM): relative imports end in `.js`, e.g.
  `import { loadConfig } from '../config/config.js'`
- never `import type` a class that Nest injects by type; decorator metadata needs the real import
- NestJS 12 with Fastify: a catch-all controller route is a bare `@All('*')` (named wildcards fail at boot), while a
  catch-all middleware route is `{*splat}` (`{/*splat}` silently matches nothing)
- every route needs a session (global `SessionGuard`); customer routes add `@UseGuards(WorkspaceGuard)` and read
  the workspace with `@CurrentWorkspace()`, never from the URL or body
- every route is documented for /docs (Swagger, never served in production): `@ApiTags`, `@ApiOperation({ summary })`,
  `@ApiBody`/`@ApiOkResponse` with `apiSchema(zodSchema)` (the same zod schema that validates it), and
  `@ApiErrors(...)` for its error replies
- money is integer minor units with its currency; times are UTC `Date`, converted at the edge
- no em dashes in customer-facing text. Plain English for people who are not marketers

Commits, only when asked: `type(scope): what the code now does`, e.g. `feat(sender): reserve each step before
sending`. Types: feat, fix, refactor, chore, docs, test.

## Before You Finish A Change

Answer these from the code alone. If you cannot, it is not done:

1. Who can call this: anonymous, any member, admin? Where is that enforced?
2. Which ids does it take, and where is each one checked against the caller's workspace?
3. What does it return, and could it include another workspace's data or a secret?
4. What side effects does it have (email, paid call, credit), and what stops it repeating?
5. If this job runs twice, or crashes halfway, what happens?

## Source Anchors

- `docs/architecture.md`: the parts, multi-tenancy, queues and the engine roles
- `docs/sending.md`: connecting inboxes, campaigns, sending safety rules and numbers, reading replies and bounces, contacts
- `docs/leads.md`: briefs, lead finding, verification, and the bring-your-own provider keys
- `docs/security.md`: keys, mailbox logins, sign-in, rate limits, admin and support access, data
- `docs/deploy.md`: settings files per machine, the five ports, first deploy and later deploys
- `apps/api/.env.example` and `apps/worker/.env.example`: the settings each app reads
