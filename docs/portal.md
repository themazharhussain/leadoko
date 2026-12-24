# Customer Portal

What a customer sees about their own workspace: team, numbers, alerts and the weekly email. Code: `libs/application-generic/src/stats/`,
`libs/application-generic/src/workspaces/members.*`, `libs/application-generic/src/mailboxes/mailbox-usage.service.ts`, `libs/application-generic/src/mailboxes/domains/domain-health.ts`.

Every route takes the workspace from the session (`WorkspaceGuard`, `x-workspace-id`) and reads only that
workspace's `kind: 'client'` inboxes. Seeds live in their own workspace and are never `client`, so they cannot
appear; another customer's data cannot either (`apps/api/e2e/portal-stats.e2e.ts` checks both).

## Team

One workspace per company, and one workspace per person; people are added by email.

| Route                                        | Who          | What                                                                 |
| -------------------------------------------- | ------------ | -------------------------------------------------------------------- |
| `GET /workspaces/current/members`            | any member   | members by role, then open invites (`status: invited`)               |
| `POST /workspaces/current/members`           | owner, admin | `{ email, role: admin \| member }`; at most 20 an hour per workspace |
| `POST /workspaces/current/members/:id/owner` | owner        | an existing member becomes an owner too; audit `member.made_owner`   |
| `DELETE /workspaces/current/members/:id`     | owner, admin | only an owner removes an owner, never the last one                   |
| `DELETE /workspaces/current/invites/:id`     | owner, admin | withdraws an invite not yet opened                                   |

Roles: **Owner** (everything, including billing), **Admin** (campaigns and email accounts), **Member** (reads and
answers replies). An invite is Admin or Member only; ownership is given later, on purpose, with "Make owner", so a
mistyped or forwarded invite can never hand a stranger the workspace.

An address whose account already belongs to another workspace is refused (`MEMBER_HAS_WORKSPACE`, 409): one person,
one workspace, so nobody lands in the wrong one. An address already in this workspace just gets a fresh sign-in link.
Any other address with an account becomes a member at once. Any other address gets a `workspace_invites` row (14 days)
and the same emailed sign-in link as the sign-in page, worded as an invite (`notify/templates/invite.ts`). Opening
it creates the account; the sign-up hook (`libs/application-generic/src/auth/auth.ts`) then turns the newest open invite for that address
into a membership instead of making a workspace of their own (older invites from other workspaces expire).
Audit: `member.added`, `member.invited`, `member.made_owner`, `member.removed`, `member.invite_removed`.

## Overview, per inbox, export

| Route                     | What                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------- |
| `GET /stats/overview`     | emails sent today, this week (from Monday), this month, warm-up and cold apart              |
| `GET /stats/inboxes?days` | every inbox with sent, received, replies, bounces over `days` (1 to 90, default 30), totals |
| `GET /stats/export.csv`   | the same as a CSV file                                                                      |
| `GET /alerts`             | what needs a look, in plain words with a next step                                          |

Sent counts come from `mailbox_days` (`warmupSent`, `campaignSent`), which every confirmed send increments once:
a warm-up email in `OutboundEmailsService.markSent`, a campaign step in `CampaignSendsService.markSent`. The admin
inbox page reads the same rows, so the two never disagree; `test` sends never touch them. Cold emails are split by
step from the campaign `sends` rows: `sent` is the first email, `followUps` every later step. Replies, bounces and
opt-outs are leads stopped in the period (`status` replied / bounced / opted_out, by `stoppedAt`), one per person,
under the inbox that emailed them. Warm-up mail received comes from `inbound_messages`: what seeds sent, plus
replies to warm-up emails. Days are in the workspace's timezone.

## Daily limit and full volume

`GET /mailboxes` also carries `sentToday`, `dailyLimit` (today's warm-up target plus, once ready, the cold limit
from `libs/application-generic/src/sending/cold-limits.ts`) and `fullVolumeOn`: the later of day 21 of warm-up and the end of the inbox's
own ramp, counted in working days (`libs/application-generic/src/stats/full-volume.ts`).

## Domain health

`GET /domains` carries `health`: green (SPF and DMARC pass, DKIM found, no reputation bounce in 30 days), amber
(DKIM not confirmed, not checked yet, or a bounce that named a blocklist or the sender's reputation), red (SPF or
DMARC failing). Pure: `libs/application-generic/src/mailboxes/domains/domain-health.ts`.

## Alerts

Built from the brakes' stored verdict on each inbox (`warmup.health`, `health.reason`), inboxes that need signing
in again, domain health, and recoveries in the last 7 days. The words and next steps are the ones the health email
uses (`libs/application-generic/src/health/health-transition.ts`). Pure: `libs/application-generic/src/stats/alerts.ts`.

## Weekly summary

Monday 07:00 London, engine scheduler, queue `summary.weekly`: last week's numbers to every workspace's owners and
admins (`notify/templates/weekly-summary.ts`). Each workspace claims its week with one conditional update on
`weeklySummarySentFor`, so a retry never emails it twice. `WEEKLY_SUMMARY_EMAIL=false` switches it off.
