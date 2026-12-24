# Leadoko Backend Build Plan

The order the backend is built in, what each module contains and when it counts as done. Business rules come from
`../docs/warmup.md` and `../docs/outreach.md`; collections and architecture from `../leadoko-schema.html`; how code
is written from `CLAUDE.md`.

## How we work

- One module at a time, in the order below. Each starts with a short module plan the developer approves.
- Each module is built in small steps. After each step: Biome passes, the developer runs `pnpm typecheck`, the
  developer reviews, then commits.
- A module is done when its "done when" list is true and its tests pass.
- Only local Valkey and the `leadoko` database on the dev server. No real email except to our own test mailboxes.

## Module order

| #   | Module                        | Why it comes here                                         |
| --- | ----------------------------- | --------------------------------------------------------- |
| 0   | Foundation                    | Everything else is built on it                            |
| 1   | Accounts and sign-in          | Every other record belongs to a workspace                 |
| 2   | Mailbox connection            | Nothing can be warmed or sent without a mailbox           |
| 3   | Mail transport                | One way to send, read and move mail for every provider    |
| 4   | Warm-up engine                | Inboxes need about 3 weeks of warm-up before any campaign |
| 5   | Health and placement          | Pauses unhealthy inboxes before they do damage            |
| 6   | Lead finding                  | Needs ready inboxes to know how many leads to prepare     |
| 7   | Campaigns and sending         | Needs mailboxes, warm-up readiness and leads              |
| 8   | Replies, bounces and tracking | Closes the loop on what was sent                          |
| 9   | Billing and limits            | Plans, allowances and add-on packs                        |
| 10  | Operations                    | Admin views, alerts, kill switches in the database        |

Modules 4 and 5 can start running on our seed inboxes while 6 to 8 are built, which matches the rollout timeline.

## 0. Foundation

- Project setup: `package.json` with exact versions, TypeScript 7 (type checking), SWC (compiling), Biome, Vitest.
- Two entry points: `apps/api/src/main.ts` (Fastify HTTP) and `apps/worker/src/main.ts` (background work, `ENGINE_ROLES`).
- `libs/application-generic/src/config`: reads and checks every environment variable with zod at startup; the app refuses to boot if one
  is missing or too weak.
- `libs/application-generic/src/logger`: pino JSON logs with `requestId` / `jobId` and a redact list for secrets.
- `libs/application-generic/src/errors`: typed error codes and the one fixed sentence for unexpected errors.
- `libs/dal`: the PostgreSQL schema, the Prisma client and the tenancy guard that refuses customer queries without `workspaceId`.
- `libs/application-generic/src/queues`: Valkey connection, queue names, the scheduler leader lock and mailbox leases.
- `libs/application-generic/src/crypto`: `sealSecret` / `openSecret` (AES-256-GCM) for mailbox tokens and passwords.
- `GET /health` on the api; a heartbeat log on the engine.
- `ecosystem.config.js` for PM2: `api` ×2, `engine` ×1.

Done when: both entry points start against local Valkey and the dev database; config refuses a missing or short
secret; tests cover crypto, config, tenancy, lock and lease logic.

## 1. Accounts and sign-in

- Better Auth with emailed sign-in links (Prisma adapter, transactions off).
- `workspaces`, `members` (owner, admin, member), the active-workspace guard on every customer route.
- `audit_log` for changes that matter.
- System email through SMTP (SendGrid), with a log-only mode for local and dev.
- `cleanDisplayName` for names that other people see.

Done when: sign up, sign in by link, create and switch workspace; a member of one workspace gets 404 on another
workspace's ids.

## 2. Mailbox connection (built; rules in docs/connect.md)

- Google app password (Gmail and Google Workspace), live IMAP + SMTP login test, no email sent.
- Sign in with Microsoft (one inbox), with PKCE, one-time state, permission check and same-address reconnect.
- Whole company for Google Workspace and Microsoft 365, only after the workspace proves the domain with a DNS
  record; one domain per workspace; checked every hour, mailboxes paused and resumed with their grant.
- Other providers over IMAP and SMTP: Zoho Mail and Namecheap Private Email as their own buttons, Yahoo, iCloud,
  AOL, GoDaddy, Fastmail, Hostinger and IONOS recognised from the address, anything else with typed server
  settings. Server names are checked to be public before we connect (no reaching our own network).
- Bulk import of up to 50 from a pasted list or CSV, in the background; Microsoft rows wait for sign-in.
- Domain records: SPF and DMARC decide pass or fail, DKIM is advisory; checked on connect, daily and on demand.
- Reconnect needed: every 6 hours each inbox's own login is tried; refused twice (or a revoked Microsoft
  sign-in) marks it `reconnect`, and a later working check clears it.
- Disconnect deletes the mailbox and its login.

Done with a real account: thedevdigi@gmail.com by app password. Still to do with real accounts: one Outlook.com
sign-in, one Zoho or Namecheap inbox, and the two whole-company flows (example.com Workspace admin; a Microsoft 365
trial tenant). Later: refuse Microsoft sign-ins for addresses not hosted by Microsoft (e.g. a Gmail-named Microsoft account), mailbox_errors and mailbox_reputation (with Module 3 and 5).

## 3. Mail transport

- One interface for every provider: send, find a message by header, move out of spam, mark read, reply in thread,
  read new mail since the sync marker.
- Gmail API, Microsoft Graph and IMAP/SMTP implementations.
- Sync markers stored on the mailbox (`historyId`, `deltaLink`, `UIDNEXT`).
- Optional server capabilities degrade, never fail the mailbox; the provider's own error words are kept.

Done when: the same test suite passes against one mailbox of each kind.

## 4. Warm-up engine

- `warmup_conversations`: the conversation library, generated once with Claude and filtered.
- Daily plan per mailbox (`mailbox_plans`): ramp 3, +2 a day, up to 40; slow-downs; one email per seed per day.
- `warmup.plan` and `warmup.send` jobs spread 08:00–20:00 with random gaps.
- Seed side: `seed.act` finds the email by token, records placement, rescues from spam, opens, replies ~35%.
- `warmup_messages`, `mailbox_days` with placement by provider.
- Readiness: day 21 and 85%+ inbox → `ready`.

Done when: our seed inboxes and hand-warmed inboxes run a full day on their own and the numbers in `mailbox_days`
match what happened in the mailboxes.

## 5. Health and placement

- Nightly check: inbox rate under 70%, bounces over 3%, blocklists, DNS; pause, slow or recover with
  `health_events` and a message to the customer.
- 3-day placement test for existing inboxes (`placement_tests`): skip ahead or recovery mode.

Done when: a simulated bad week pauses a mailbox and a good week recovers it, with the reason shown.

## 6. Lead finding

- `briefs` and the AI search plan; `slices` with bookmarks; `waitlist` filled from Companies House and Hunter
  Discover (free), scored once by AI.
- Morning preparation per workspace timezone: take only what ready inboxes can send; Hunter Domain Search, AI
  picks the person, MillionVerifier checks, AI writes the opening lines.
- Shared `companies` and `people` cache (90 days), `contact_locks`, `credit_ledger` (reserve, commit, refund),
  `usage_ledger`, `run_logs`, `PAID_CALLS_DISABLED`.
- Review-first mode.

Done when: a test brief fills its waiting list, a morning run prepares exactly the leads the ready inboxes can
send, and nothing is paid twice.

## 7. Campaigns and sending

- `campaigns` with steps (days 0, 3, 5, 7) and variants, `enrolments`, `sends`.
- Reserve then send, resolve exactly once, the reclaimer, early-fire protection.
- Per ready mailbox per day: follow-ups first, then up to 5 new; weekdays 08:00–18:00; random gaps; 1 new person
  per company per day.
- Suppressions checked at choosing and again before sending; similarity check against the last 50 emails.

Done when: a test campaign sends through two mailboxes for several days with no duplicate, no early follow-up and
no send outside the window, including after the engine is killed mid-send.

## 8. Replies, bounces and tracking

- `mailbox.poll` every 15 minutes; replies matched by `In-Reply-To`, sorted cheapest first: headers, keywords, AI.
- Human reply → stop and hand over; no thanks or hard bounce → suppress; out of office → resend the intro when back.
- When anyone at a company replies, stop their colleagues too.
- One-click unsubscribe; opens and clicks on later emails only, machine activity ignored.
- Auto-pause a campaign on bounces over 3% or complaints over 1.5%.

Done when: each reply type from a test inbox produces the right outcome.

## 9. Billing and limits

- Stripe plans (300 / 1,000 / 3,000 companies a month), add-on packs, no rollover, daily safety cap.
- Limit reached → briefs pause, follow-ups continue.

## 10. Operations

- Admin views per mailbox and per brief (plans, run logs, errors, health).
- Alerts: new error type, stuck engine, morning preparation late, low provider balances, high bounces.
- Kill switches stored in the database so they flip without a restart.
- Sentry with release tags.

## Before launch

- Microsoft publisher verification: join the Microsoft Cloud Partner Program and link it to our Entra app, with
  example.com as the verified domain. Until then Microsoft shows Leadoko as "unverified", and many companies only
  let staff approve verified apps.
- Captcha (Cloudflare Turnstile) on the sign-in form.
