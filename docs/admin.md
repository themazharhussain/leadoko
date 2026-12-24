# Platform Staff (super_admin)

How Leadoko staff see across customers and step into a customer's workspace for support. Code: `libs/application-generic/src/admin/`,
`libs/application-generic/src/workspaces/support-sessions.service.ts`.

## Two kinds of role, never mixed

| Role                         | Where it lives                      | What it means                                                           |
| ---------------------------- | ----------------------------------- | ----------------------------------------------------------------------- |
| `user` / `super_admin`       | `role` on the Better Auth user      | Leadoko staff or not. Set by a super admin (Admin, Staff) or the script |
| `owner` / `admin` / `member` | `members` collection, per workspace | What a customer may do inside their own workspace                       |

A super_admin is not a member of any customer workspace. They reach one only through a support session (below).
`role` is a Better Auth `additionalFields` entry with `input: false`. Better Auth's `admin` plugin is not used: in 1.7
it always ships impersonation, set-role, create-user and set-password endpoints with no switch to remove them, and
Leadoko uses none of its features.

## Setting up a super_admin

1. An engineer runs, on a machine with the database settings (after `pnpm build` or while `pnpm dev` runs):

   ```
   pnpm --filter @leadoko/api script make-super-admin person@example.com   # shows the change, then asks you to type "yes"
   ```

   If the person has no account yet, it creates one through Better Auth, already a super admin, so they get **no
   customer workspace and no welcome email**; someone who was a customer before keeps their workspace. It writes a
   `user.role.granted` entry to the audit log as a **staff entry**: filed under the fixed `STAFF_AUDIT_WORKSPACE_ID`
   (all zeros), never a customer's workspace, shown in Admin, Audit log as "Leadoko staff" and under "Staff only".
   Other staff actions (`admin.*`) are filed the same way; support visits stay in the workspace visited. A super admin can also do this in **Admin, System, Staff** (`GET/POST /admin/staff`,
   `DELETE /admin/staff/:userId`): add by email (an account is made if there is none) or take the role back, which
   also signs them out everywhere (their sessions are deleted), so their next click lands on the sign-in page. Nobody can remove themselves, so a super admin is always left. Every change writes
   `user.role.granted` or `user.role.revoked`, with who made it, to the audit log.
2. The person signs in on the sign-in page with the emailed link, as anyone does. There is no second step: every
   `/admin` route (`SuperAdminGuard`) needs only `role === 'super_admin'` on the signed-in user. Anyone else gets 404,
   like a route that does not exist. Their sign-in link lands on the admin dashboard (`/admin`), even when they also
   have a workspace of their own.

Decided 2 Nov 2026: staff use the same magic link as customers, with no authenticator code. The emailed link is the
only proof, so the security of a staff mailbox is the security of every customer workspace: staff mailboxes must
have their own provider's two-step sign-in turned on.

## What staff see about a customer

The customer drawer shows when the owner last signed in (stamped on the user at every emailed-link sign-in; older
accounts fall back to their newest stored session). It also shows what a paying customer pays: the price,
next payment or end date, a failed payment, a smaller plan waiting, and the saved card, all from our billing record,
which Stripe's webhooks keep. Its invoices are read from Stripe by our server with our key
(`GET /admin/workspaces/:id/invoices`), so staff never need a Stripe login. Refunds stay in Stripe.

Plan changes, payments and new cards go in the audit log, by the owner who pressed the button in the last 30 minutes, or "stripe" when Stripe did it on its own (a renewal, a retry) (`libs/application-generic/src/billing/billing-audit.ts`):
`plan.started`, `plan.changed`, `plan.downgrade_scheduled`, `plan.downgrade_cancelled`, `plan.cancelled`,
`plan.resumed`, `plan.ended`, `payment.paid`, `payment.failed`, `card.changed`. They are worked out from the billing
account before and after each Stripe webhook, so each change is logged once. Filter the audit log with "billing".

## Credits

Admin, System, Credits shows each paid provider: what is left, read live from Hunter (`/account`) and MillionVerifier
(`/credits`) when the page opens, and what we used this calendar month from our own `usage_ledger` (paid calls, free
lookups our shared store answered, cost). Anthropic offers no balance to read, so Claude shows use only; its balance
is in the Anthropic console. Below a tenth of the Hunter plan, or 2,000 checks, the row is marked Low.

## Pausing a customer

Staff stop everything a workspace sends: Admin, Customers, open the workspace, **Pause this customer**, with a reason
(`POST /admin/workspaces/:id/pause`, `{ reason }`; **Start this customer again** is `/resume`). The pause is stored on
the workspace (`pause: { at, by, reason }`) and is absent while it runs (`libs/application-generic/src/workspaces/workspace-pause.ts`).

- **Planners skip it:** campaigns reserve nothing (no email taken from the allowance), warm-up plans no day, and lead
  finding makes no paid lookups.
- **The sender refuses it:** an email queued before the pause is skipped as `workspace_paused`; a campaign step is
  given back and planned again once started, like `SENDING_DISABLED`. Answering a reply says `WORKSPACE_PAUSED`.
- **Reading goes on:** replies, bounces and opt-outs are still read, so nothing is missed meanwhile.
- **The customer** sees "Paused by Leadoko. Nothing is being sent from your account right now. We'll be in touch."
  on every page (`/me` marks the workspace `paused`).
- **The audit log** gets `admin.workspace_paused` (with the reason) and `admin.workspace_resumed` in that workspace,
  listed under "Staff only".

## Support access

Staff can do anything in any workspace, including reading its inbox and making changes. The privacy policy says so,
and promises that every access is logged.

- `POST /admin/workspaces/:id/support-session` opens access for 1 hour in one click. A `reason` is optional (up to
  300 characters, no links or email addresses, because other staff read it in the audit log). It is bound to the Better Auth
  session that opened it: signing out or signing in again ends it. Opening a new one ends the previous one.
- While open, the frontend sends `x-workspace-id` as usual. `WorkspaceGuard` lets a super_admin with an open,
  unexpired support session for that workspace in, with the rights of an `owner`, and marks the request
  (`request.support`). Members are checked first and are unaffected.
- `DELETE /admin/support-session` ends it at once.

Audit entries, all with the real staff user id:

| Action                    | When                                 | Details                      |
| ------------------------- | ------------------------------------ | ---------------------------- |
| `support.session.started` | a session opens                      | `expiresAt`, `reason` if any |
| `support.session.ended`   | ended by hand or by starting another |                              |
| `support.request`         | every non-GET request during support | `method`, `route` (pattern)  |

`support.request` is written before the change runs, so a change that fails halfway is still on record. Request
bodies are never logged. The usual audit entries (e.g. `workspace.renamed`) also carry the staff user id, because
every route takes it from the session. Expired `support_sessions` records are deleted 30 days after they expire; the
audit log is the permanent record.

## Admin routes

All need a super_admin. Lists take `limit` (1 to 100, default 25) and `cursor` (the previous page's
`nextCursor`) and answer `{ items, nextCursor }`, newest first.

| Route                                        | Filters                                              |
| -------------------------------------------- | ---------------------------------------------------- |
| `GET /admin/overview`                        |                                                      |
| `GET /admin/workspaces`                      | `search` (name)                                      |
| `GET /admin/workspaces/:id`                  |                                                      |
| `GET /admin/mailboxes`                       | `search` (address), `status`, `kind`, `workspaceId`  |
| `GET /admin/mailboxes/:id`                   |                                                      |
| `GET /admin/alerts`                          |                                                      |
| `GET /admin/seed-load`                       |                                                      |
| `GET /admin/domains`                         | `search` (name), `status` (DNS state), `workspaceId` |
| `GET /admin/audit-log`                       | `workspaceId`, `action` (prefix)                     |
| `GET /admin/campaigns`                       | `search` (name), `status`, `workspaceId`             |
| `GET /admin/jobs`                            |                                                      |
| `POST /admin/jobs/:queue/retry-failed`       |                                                      |
| `GET /admin/controls`                        |                                                      |
| `PUT /admin/controls/:key`                   |                                                      |
| `POST /admin/workspaces/:id/support-session` |                                                      |
| `DELETE /admin/support-session`              |                                                      |

Every read across workspaces runs inside `acrossWorkspaces(reason, ...)`. Mailbox replies are built field by field
and the login secret is excluded by the schema, so no list can carry a secret.

## Operations

- `GET /admin/jobs` reads every queue's depth straight from BullMQ (`libs/application-generic/src/queues/queue-names.ts`) and groups the
  failed jobs by the first line of their reason. `POST /admin/jobs/:queue/retry-failed` puts a queue's failed jobs
  back to waiting; a job runs again with the data it was queued with, which is safe because every job is idempotent.
  The retry is audited (`admin.jobs.retried`), filed in the staff member's own first workspace since audit entries
  belong to a workspace.
- `GET /admin/controls` shows the emergency switches (`SENDING_DISABLED`, `PAID_CALLS_DISABLED`, the `WARMUP_*`
  flags) as the api booted with them. They are environment settings, not a runtime store: `PUT /admin/controls/:key`
  always answers `CONTROL_READ_ONLY`, telling staff to change `.env` on the server and restart the engine. The admin
  dashboard shows them read only for the same reason.

## Inboxes

`GET /admin/mailboxes` lists every inbox, our seeds as well as customers' client inboxes (`kind` = `client`, `seed`
or `all`, the default). Each row carries `displayStatus`: the stored status, or `sending` for a ready client inbox
that sent campaign mail today (`mailbox_days.campaignSent > 0` on the UTC day). `sending` is never stored; asking
for `status=sending` finds today's senders first and lists the ready client inboxes among them. Seeds show their own
status.

`GET /admin/mailboxes/:id` is one inbox, seed or client: the row, its warm-up state (`warmup.day`, `warmup.target`,
mode), `dailyLimit`, the brakes' stored `verdict` (band, reason, cold factor, held until) and `series`, the last 30
days oldest first with each day's warm-up sends, campaign sends and inbox rate. The rate is (inbox + tab) of
everything sent that day across every receiving provider, or null for a day with nothing placed
(`libs/application-generic/src/health/mailbox-series.ts`). The admin page `/admin/mailboxes/:id` charts it.

## Alerts

`GET /admin/alerts` answers `{ items, counts }`, newest first, each with the plain sentence the customer was given
(`libs/application-generic/src/admin/admin-alerts.ts`):

| Kind               | Source                                                                                |
| ------------------ | ------------------------------------------------------------------------------------- |
| `mailbox_paused`   | a client inbox with `warmup.health` paused, dated from its latest `health_events` row |
| `mailbox_slowed`   | the same, slowed                                                                      |
| `blocklisted`      | a `health_events` row with reason `blocklisted` in the last 30 days                   |
| `reputation_block` | bounces in the last 30 days whose cause was `reputation_block`, grouped by the inbox  |
| `dns_failing`      | a domain whose DNS state is failing, with its listed problems                         |

We no longer check blocklists ourselves, so a bounce that blames the sender's reputation is the signal. At most 100
of each source; the admin lists give the full picture.

## Seed sign-in details

A seed's panel on `/admin/seeds` shows it as Zapmail does, each value read from Zapmail only when needed
(`libs/application-generic/src/admin/admin-seed-zapmail.service.ts`, super_admin only, seeds only):

| Route                                    | When it is called                              | What                                                     |
| ---------------------------------------- | ---------------------------------------------- | -------------------------------------------------------- |
| `GET /admin/seeds/:id/zapmail`           | the panel opens                                | first and last name, username, `isAdmin`; never a secret |
| `POST /admin/seeds/:id/zapmail/password` | a press of the eye                             | the password; audit `admin.seed.password_viewed` first   |
| `GET /admin/seeds/:id/zapmail/code`      | while the panel is open, as each code runs out | the two-step code and its seconds left                   |
- Nothing is stored: the seed's Zapmail id is cached in Valkey for 7 days so code refreshes do not search again.
- `isAdmin`: the seed is its Google domain's Workspace admin mailbox. Zapmail's API has no admin field; the domain's
  `dmarcEmail` is that mailbox, the same one Zapmail tags "Admin" (checked 7 Dec 2026). Microsoft seeds are never
  tagged: Zapmail runs those domains from a separate sub-admin. The list's tags come from one domains call, cached an
  hour; when Zapmail does not answer the list still loads, untagged.
- Password and code replies are `Cache-Control: no-store`; the dashboard forgets the password when it is hidden.

## Seed load

`GET /admin/seed-load` groups every seed by the provider that receives for it (google, microsoft, yahoo, other) and
gives, over the last 7 days of `warmup_messages`, how many warm-up emails each seed received a day on average. A
provider whose average is over `SEED_LOAD_BUY_MORE_ABOVE` (40, `libs/application-generic/src/warmup/shared/pattern-limits.ts`) is flagged
`buyMore`: the admin page `/admin/seeds` then says "Average over 40 a day: buy a new batch of seed inboxes".
