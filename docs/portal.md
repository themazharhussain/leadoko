# Customer Portal

What a customer sees about their own workspace: team, numbers, alerts and the weekly email. Code: `libs/application-generic/src/stats/`,
`libs/application-generic/src/workspaces/members.*`, `libs/application-generic/src/mailboxes/mailbox-usage.service.ts`, `libs/application-generic/src/mailboxes/domains/domain-health.ts`.

Every route takes the workspace from the session (`WorkspaceGuard`, `x-workspace-id`) and reads only that
workspace's inboxes. Another customer's data cannot appear (`apps/api/e2e/portal-stats.e2e.ts` checks it).

## Team

One workspace per company, and one workspace per person; people are added by email.

| Route                                        | Who          | What                                                                 |
| -------------------------------------------- | ------------ | -------------------------------------------------------------------- |
| `GET /workspaces/current/members`            | any member   | members by role, then open invites (`status: invited`)               |
| `POST /workspaces/current/members`           | owner, admin | `{ email, role: admin \| member }`; at most 20 an hour per workspace |
| `POST /workspaces/current/members/:id/owner` | owner        | an existing member becomes an owner too; audit `member.made_owner`   |
| `DELETE /workspaces/current/members/:id`     | owner, admin | only an owner removes an owner, never the last one                   |
| `DELETE /workspaces/current/invites/:id`     | owner, admin | withdraws an invite not yet opened                                   |

Roles: **Owner** (everything, including billing), **Admin** (campaigns and email accounts), **Member** (reads replies and
the team). An invite is Admin or Member only; ownership is given later, on purpose, with "Make owner", so a
mistyped or forwarded invite can never hand a stranger the workspace.

Every address gets the same reply and the same emailed sign-in link, worded as an invite (`notify/templates/invite.ts`),
and a `workspace_invites` row (14 days), whether or not it has an account, so an invite never says who has one. The
person joins by signing in: the sign-in hook (`libs/application-generic/src/auth/auth.ts`) turns the newest open invite
for their address into a membership when they have no workspace yet (older invites from other workspaces expire). Someone
who already belongs to a workspace joins nothing: one person, one workspace. Leadoko staff are never added to a team.
Invites are limited per workspace (20 an hour) and per inviting person across workspaces (40 an hour).
Audit: `member.invited`, `member.made_owner`, `member.removed`, `member.invite_removed`.

## Overview, per inbox, export

| Route                     | What                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------- |
| `GET /stats/overview`     | emails sent today, this week (from Monday), this month                                      |
| `GET /stats/inboxes?days` | every inbox with sent, received, replies, bounces over `days` (1 to 90, default 30), totals |
| `GET /stats/export.csv`   | the same as a CSV file                                                                      |
| `GET /alerts`             | what needs a look, in plain words with a next step                                          |

Sent counts come from `mailbox_days` (`campaignSent`), which every confirmed send increments once, in
`CampaignSendsService.markSent`. The admin
inbox page reads the same rows, so the two never disagree; `test` sends never touch them. Cold emails are split by
step from the campaign `sends` rows: `sent` is the first email, `followUps` every later step. Replies, bounces and
opt-outs are leads stopped in the period (`status` replied / bounced / opted_out, by `stoppedAt`), one per person,
under the inbox that emailed them. Days are in the workspace's timezone.

## Daily limit and full volume

`GET /mailboxes` also carries `sentToday`, `dailyLimit` (the cold limit from `libs/application-generic/src/sending/cold-limits.ts`) and `fullVolumeOn`: the end of the inbox's
cold ramp, counted in working days (`libs/application-generic/src/stats/full-volume.ts`).

## Domain health

`GET /domains` carries `health`: green (SPF and DMARC pass, DKIM found, no reputation bounce in 30 days), amber
(DKIM not confirmed, not checked yet, or a bounce that named a blocklist or the sender's reputation), red (SPF or
DMARC failing). Pure: `libs/application-generic/src/mailboxes/domains/domain-health.ts`.

## Alerts

Built from the brakes' stored verdict on each inbox (`health`, `health.reason`), inboxes that need signing
in again, domain health, and recoveries in the last 7 days. The words and next steps are the ones the health email
uses (`libs/application-generic/src/health/health-transition.ts`). Pure: `libs/application-generic/src/stats/alerts.ts`.

## Weekly summary

Monday 07:00 London, engine scheduler, queue `summary.weekly`: last week's numbers to every workspace's owners and
admins (`notify/templates/weekly-summary.ts`). Each workspace claims its week with one conditional update on
`weeklySummarySentFor`, so a retry never emails it twice. `WEEKLY_SUMMARY_EMAIL=false` switches it off.
