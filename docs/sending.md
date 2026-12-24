# Sending One Email

How one email leaves a connected mailbox: reserved first, sent once, never twice. Code: `libs/application-generic/src/sending/`. Campaigns decide _what_ to send
(`campaigns.md`); this is only _how_. Reading replies is `reading.md`.

## Flow

```
caller (campaign, test tool)
  → OutboundEmailsService.reserve(key, mailbox, day, email)   unique key; a duplicate sends nothing
  → queue mailbox.send { key, workspaceId }                   one job id per key
sender role (engine, ENGINE_ROLES has "sender")
  → SENDING_DISABLED? skip
  → take or renew the mailbox lease; another engine holds it → refuse, the job retries later
  → mailbox reconnect or paused? skip
  → claim the reservation (reserved/failed_safe → sending, attempts + 1) in one atomic update
  → adapter: open the sealed login, call the provider
  → sent | failed_safe | ambiguous, and the provider's words into mailbox_errors on failure
worker role, every 5 minutes: the reclaimer
```

The email itself lives on the reservation, so a job can only send what was reserved. Its Message-ID is minted at
reservation, on the sending mailbox's own domain, and reused by every attempt.

### Open pixel

A campaign step from a campaign with `openTracking` on carries an HTML part ending in a 1x1 image (docs/campaigns.md,
Open tracking). It is added by `CampaignEmailBuilder` and nowhere else: test sends never have one.

## Reservation states (`outbound_emails`)

| State         | When                                                                                  |
| ------------- | ------------------------------------------------------------------------------------- |
| `reserved`    | Written by `reserve`. Waiting for its job                                             |
| `sending`     | An attempt holds it and is talking to the provider                                    |
| `sent`        | The provider accepted it. Its Message-ID, provider id and thread id are stored        |
| `failed_safe` | Proven not sent. `canRetry` true: the job retries it (up to 5 attempts). False: final |
| `ambiguous`   | It may have gone. Never retried automatically                                         |
| `skipped`     | Never handed to a provider: sending switched off, mailbox gone or stopped, or expired |

The reclaimer turns a `sending` older than 15 minutes into `ambiguous` (the engine died mid-call), and a `reserved` or
retryable `failed_safe` older than 6 hours into `skipped` (`expired`). It never sends.

Daily counters belong to the reservation: `dailyCount` counts every reservation of that day that may have gone
(reserved, sending, sent, ambiguous, retryable failed_safe). Only skipped and final safe failures give the slot back.

## Errors

Every failure is one of four kinds, with one typed code each (logs, `mailbox_errors`, the customer's message):

| Kind          | Code                       | Means                                                       | Then                    |
| ------------- | -------------------------- | ----------------------------------------------------------- | ----------------------- |
| `auth_failed` | `MAILBOX_AUTH_FAILED`      | Login or token refused (535/534, 401/403, `invalid_grant`)  | final; mailbox stopped  |
| `not_sent`    | `MAILBOX_SEND_DEFERRED`    | Before the provider took anything, or a 4xx/429 "not now"   | retried, max 5 attempts |
| `rejected`    | `MAILBOX_SEND_REJECTED`    | A definite "no" (5xx SMTP reply, HTTP 400)                  | final                   |
| `ambiguous`   | `MAILBOX_SEND_UNCONFIRMED` | Timeout or dropped connection once the email may be written | final, never resent     |
- **SMTP:** connecting and logging in write nothing, so any failure there is `not_sent` (or `auth_failed`). A refused
  MAIL FROM, RCPT TO or DATA, or a 4xx/5xx reply to the end of the message, means the server did not take it. Anything
  else once the envelope starts (timeout, dropped connection) is `ambiguous`.
- **Gmail API and Graph:** token and draft calls happen before the send call, so their failures are never ambiguous.
  On the send call a 4xx is a definite refusal (429 retried), while a 5xx, a timeout or a dropped connection is
  `ambiguous`. A connection that never opened (DNS, refused) is `not_sent` on any call.
- An auth failure marks an inbox with its own login `reconnect` (docs/connect.md). A company-grant inbox is `paused`
  instead; the hourly grant check resumes it.
- The provider's own words go to `mailbox_errors` (kept 90 days), never to a log or a customer.
- **Slow down:** an SMTP 421 or 454, or an HTTP 429 (or Gmail's rate-limit 403), means the server wants fewer of us.
  The mailbox cools down for `SEND_COOL_DOWN_MS` (20 minutes, `mailboxes.sendCoolingUntil`): every email waiting on
  it is put back on the queue until then, unchanged and without using an attempt. Knocking again straight away is what
  gets an account blocked.

## Providers

| Connected by                | Sends with                                                                | Threading a reply                      |
| --------------------------- | ------------------------------------------------------------------------- | -------------------------------------- |
| Google app password         | SMTP, smtp.gmail.com:465 (587 fallback)                                   | In-Reply-To + References               |
| Other providers (IMAP/SMTP) | SMTP, the stored server settings                                          | In-Reply-To + References               |
| Google whole company        | Gmail API `users.messages.send`, as the person via domain-wide delegation | In-Reply-To + References + `threadId`  |
| Sign in with Microsoft      | Graph `/me`, token from the refresh token                                 | `createReply` on the parent's Graph id |
| Microsoft whole company     | Graph `/users/{address}`, app token for the tenant                        | `createReply` on the parent's Graph id |
- **SMTP** connects to the checked public address of the stored host (re-checked every send) with the certificate
  checked against the name; STARTTLS is required on 587. A server that replaces the Message-ID (Microsoft 365) gives
  us its own, which is stored instead.
- **Gmail API** sends the same RFC 5322 bytes SMTP would (nodemailer MailComposer), then reads back the delivered
  Message-ID header once.
- **Graph** creates a draft (new email: `POST messages`; reply: `createReply`), records its Message-ID, then sends it.
  Ids are immutable (`Prefer: IdType="ImmutableId"`), so the stored id still finds the email in Sent Items. Graph sets
  its own Message-ID. A reply without the parent's Graph id is refused rather than sent as a new conversation.
- Extra headers are limited to `X-Ref-Code` (`EXTRA_HEADER_NAMES`), single-line printable ASCII. Graph sends them as
  `internetMessageHeaders`.

## Microsoft tokens

Sending and reading get Graph tokens from one place, `libs/application-generic/src/sending/adapters/graph-tokens.ts`.

- Access tokens are cached in Valkey, sealed with `MAILBOX_ENCRYPTION_KEY`, until 5 minutes before Microsoft's
  `expires_in`: per mailbox (tied to a hash of the stored refresh token, so a reconnect or rotation never reuses an
  old one) and per organisation for whole-company app tokens. Most calls never reach Microsoft.
- A renewal holds a per-mailbox lock (`SET NX PX`, 30 s). Under it the stored login is read again, so a token another
  job just renewed is used instead. A job that finds the lock taken waits up to 15 s for that job's token, then
  retries later. Microsoft rotates refresh tokens, and two renewals at once could store one already replaced.
- A rotated refresh token is stored before its access token is used, tried 3 times. If it still cannot be stored the
  access token is dropped, the failure is logged with ids only and the job retries later (`not_sent`).
- A refused renewal (`invalid_grant`, `interaction_required`, ...) reads the stored login again and tries once more;
  only a second refusal marks the mailbox `MAILBOX_AUTH_FAILED`. A 429, a 5xx, a timeout (10 s) or no answer from the
  token service is temporary and never asks for a reconnect.
- The regular login check (`login-checks.service.ts`) still renews on its own, outside the lock.

## Test send (local and dev only)

`pnpm --filter @leadoko/api script test-send <from mailbox> <to inbox>` reserves one plain email and queues it for a running engine with the
sender role. It refuses unless `APP_ENV` is local or dev and the recipient is in `TEST_RECIPIENTS`. The engine must
have `SENDING_DISABLED=false`. It writes the reservation to the database in `DATABASE_URL`.

## Numbers

All in `libs/application-generic/src/sending/limits.ts`: 5 attempts, 30 s first backoff, 15 s connect, 60 s SMTP socket, 30 s HTTP call,
5 minute lease, 15 minute stuck send, 6 hour expiry, reclaimer every 5 minutes, 8 sends at once per sender. Microsoft
tokens: 10 s token call, 30 s renewal lock, 15 s wait (checked every 250 ms), 5 minute expiry margin, 3 saves 200 ms
apart.

## Cold sending rules

When an inbox may send campaign email and how much. Numbers are in `libs/application-generic/src/sending/limits.ts`,
the rules in `sending/cold-limits.ts` (`ColdLimitsService` answers them for one mailbox).

| Rule               | Value                                                                                                                                                                                                                                                                                                       |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ready              | A mailbox is `ready` the moment its connection is verified (`readyAt` is stamped then). The domain's MX, SPF and DMARC must also pass; a shared address like gmail.com always does                                                                                                                          |
| May send cold      | `canSendCold`: status `ready`, band not `quarantined` or `blocked`, and the DNS gate open (`dnsGateClosed`)                                                                                                                                                                                                 |
| Cold ramp          | **5** campaign emails on the first ready day, **+5** each day after (`COLD_RAMP_START`, `COLD_RAMP_STEP`, from `mailboxes.readyAt`), up to **30** a day; **40** once mature: ready for 90 days with no `throttled`, `quarantined` or `blocked` health event since (`COLD_DAILY_LIMIT*`, `COLD_MATURE_DAYS`) |
| Daily send limit   | the lower of the cold ramp after the brakes (`coldLimit × coldFactor`, rounded down) and the mailbox's own `dailyLimit` when one is set (`dailySendLimit`)                                                                                                                                                  |
| New contacts a day | `limit ÷ (1 + follow-ups)`, rounded down, so each day's first emails leave room for their follow-ups later; never more than 5 (`COLD_NEW_FIRST_EMAILS_MAX`)                                                                                                                                                 |
| Follow-ups         | days **3, 5 and 7** after the first email (`FOLLOW_UP_OFFSET_DAYS`), in the same thread from the same inbox                                                                                                                                                                                                 |
| Hours              | Monday to Friday 08:00 to 18:00 in the lead's timezone, with gaps of at least 10 minutes (`COLD_GAP_MIN_MS`) plus a random extra                                                                                                                                                                            |
| Same company       | one new person per company per day across the workspace, `COMPANY_PER_CAMPAIGN_MAX` per campaign, colleagues 3 to 5 days apart                                                                                                                                                                              |
| Contact locks      | an address is held by one workspace for 90 days (`contact_locks`)                                                                                                                                                                                                                                           |
| Open tracking      | per campaign, **off** by default (`CAMPAIGN_OPEN_TRACKING_DEFAULT`); opens within 60 s, clicks within 30 s and several clicks within 5 s are labelled `auto`, never a person (`OPEN_KINDS`)                                                                                                                 |

More volume means more inboxes and domains, never more per inbox. Leads are re-checked before sending if their check
is older than 90 days.

## Health

Checked for every inbox each morning when its day is planned (`health/brakes.ts`, a pure rule;
`libs/application-generic/src/health/` stores the verdict and tells the customer). Four bands: `healthy`, `throttled`,
`quarantined`, `blocked`. Only what campaigns measure counts: bounces and the DNS records.

| Signal                   | Window, floor     | Band          | Sending                                      |
| ------------------------ | ----------------- | ------------- | -------------------------------------------- |
| Bounces 5%+ of what sent | 30 days, 100 sent | `quarantined` | paused 7 days                                |
| Bounces 10%+             | 30 days, 100 sent | `blocked`     | paused 30 days                               |
| After a hold ends        | 72 hours          | `throttled`   | half volume, then trusted again              |
| SPF or DMARC failing     | 3 days            | (kept)        | paused until the records pass (the DNS gate) |
- A hold (quarantine, block) runs its full term even if the numbers improve, then 72 hours at half volume.
- `mailboxes.health` holds the band, `coldFactor` (1, 0.5 or 0), the rates and when a hold or rest ends. Campaign
  sending reads it when planned; nothing else needs to.
- Every change of standing is one `health_events` row (`slowed`, `paused`, `recovered`, with the reason) and one plain
  email to each workspace owner. The change is claimed with a conditional update, so a job running twice records and
  emails once. A first verdict of healthy is not news.
- **Blocklists** are not checked (the useful lists charge commercial users). A bounce whose report names a blocklist
  or the sender's reputation is stored as `reputation_block` and counts like any bounce; when the last 30 days hold
  one, the alert email tells the owner to check the domain at MXToolbox and Spamhaus by hand (docs/connect.md).
- **Auto-pause a campaign:** bounces over 3% (or 8% hard stop) or spam complaints over 1.5% across 7 days (min 50 sent).

## Never build

Automatic newsletter or tool sign-ups in a customer's name; spreading over many OAuth apps to dodge enforcement; fake
business events under real people's names; promising "never caught".

## Policy watch

Re-read these every 3 months, and whenever deliverability drops.

| Page                                                                                                                                                 | Check for                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| [Google: email sender guidelines](https://support.google.com/a/answer/81126)                                                                         | volume, spam-rate, authentication rules |
| [Gmail program policies](https://www.google.com/gmail/about/policy/)                                                                                 | what counts as abuse or automation      |
| [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy)                                            | what we may do with mailbox access      |
| [Google OAuth verification FAQ](https://support.google.com/cloud/answer/9110914)                                                                     | review needed for Gmail scopes          |
| [Outlook.com postmaster](https://sendersupport.olc.protection.outlook.com/pm/)                                                                       | Microsoft sender requirements           |
| [Exchange Online limits](https://learn.microsoft.com/en-us/office365/servicedescriptions/exchange-online-service-description/exchange-online-limits) | sending and recipient limits            |
| [Microsoft publisher verification](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview)                        | app trust for organisations             |
