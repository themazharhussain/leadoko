# Inboxes, Campaigns and Sending

How people connect inboxes, how a campaign becomes emails, how one email is sent safely, and how replies come back.
Numbers live in `libs/application-generic/src/sending/limits.ts` (and `reading/limits.ts`, `replies/limits.ts`).

## Connecting inboxes

Code: `libs/application-generic/src/mailboxes/`.

| Method                      | For                                                                                  | What is stored                      |
| --------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------- |
| **Google app password**     | One Gmail or Google Workspace inbox                                                  | Encrypted app password              |
| **Google whole company**    | Every inbox on a Workspace domain, approved once by its super admin                  | One grant; nothing per inbox        |
| **Sign in with Microsoft**  | One Microsoft 365 or Outlook.com inbox                                               | Encrypted refresh token             |
| **Microsoft whole company** | Every inbox in a Microsoft 365 organisation, approved once by a Global Administrator | One grant; nothing per inbox        |
| **Other providers**         | One inbox anywhere else over IMAP and SMTP (Zoho, Namecheap, Yahoo, custom servers)  | Server settings; encrypted password |
| **CSV import**              | Up to 500 inboxes from one file                                                      | Same as the method each row uses    |

Send-only services (SendGrid, Mailgun) are not supported: they have no inbox to read replies from. Microsoft has no app
passwords for mail, so Microsoft inboxes always use sign-in or a grant.

Whole-company connect and Microsoft sign-in switch on only when their settings are filled in `apps/api/.env.local`
(`MICROSOFT_*`, `GOOGLE_DELEGATION_*`, `GOOGLE_SIGNIN_*`). Google app passwords and other providers need nothing.
`GET /mailboxes/connect/methods` tells the app which to show.

### Rules for every method

1. **Proved before saved.** Nothing is stored until a real login to the provider succeeds.
2. **Secrets sealed** (AES-256-GCM) and never returned by any API, log or error.
3. **One address, one workspace.** An address already connected elsewhere is refused.
4. **Same address on reconnect.** A different address is refused, so the wrong mailbox never replaces the right one.
5. **Errors in plain words** that say what to do (wrong app password, bad certificate, admin approval needed).
6. **Disconnect deletes the login** in the same write that marks the inbox disconnected.
7. **Every change is audited** (`mailbox.connected`, `mailbox.disconnected`, `grant.*`).

A new inbox is `ready` as soon as its check passes and can send campaigns straight away, starting slowly (see the ramp
below).

### Details per method

- **Google app password:** the person turns on 2-Step Verification and creates a 16 letter app password. We log in to
  `imap.gmail.com:993` and `smtp.gmail.com:465` (587 if 465 is blocked).
- **Other providers:** server settings are typed, or recognised from the address (`mailboxes/imap/mail-servers.ts`:
  Zoho, Namecheap, GoDaddy, Yahoo, AOL, iCloud, Fastmail, Hostinger, IONOS). Each server name is resolved once and
  every address must be public, then we connect to that checked address with the certificate checked against the name,
  so a mail host cannot be pointed at our own network. Connections are always encrypted.
- **Sign in with Microsoft:** OAuth with PKCE and a one-time `state` (10 minutes, tied to the signed-in person and
  workspace). Every permission (`offline_access`, `Mail.Send`, `Mail.ReadWrite`, `User.Read`) must be granted. If the
  company needs admin approval the app shows an approval link for their admin.
- **Whole company:** the Google client and Microsoft app are shared by all customers, so a grant is recorded only for the
  workspace that **proves it controls the domain**, and a domain belongs to one workspace. Google: a super admin signs in
  with Google (the directory must confirm they are a super admin) or adds a DNS record `_leadoko.<domain>` TXT
  `leadoko-verify=<code>` and authorises our client in Google Admin (domain-wide delegation). Microsoft: a Global
  Administrator signs in, then approves our consent link. Then the person picks inboxes (up to 500 at a time); each is
  tested and saved with no secret of its own. Grants are checked every hour; a failing grant pauses its inboxes and they
  resume when it passes.
- **CSV import:** columns `email, password, name, signature, imap_host, imap_port, smtp_host, smtp_port`; only email and
  password are needed. `POST /mailboxes/imports/check` shows problems and creates nothing; `POST /mailboxes/imports`
  imports the ready rows in the background. Passwords are deleted as each row finishes.

### Domain records and reconnects

- Each business domain gets a record checked when its first inbox connects, daily, and on "Check now". **SPF** and
  **DMARC** present means `passing`, either missing means `failing` (`p=none` passes). DKIM is advisory: not found
  means "not confirmed", never failing. A DNS timeout makes a domain `unknown`, never `failing`.
- **DNS gate:** a domain failing for 72 hours stops sending for every inbox on it until the records pass. Owners are
  emailed when it stops and when it resumes.
- Every 6 hours the engine logs in to each inbox with its own login. A refused password counts after two checks in a
  row (Microsoft "revoked" counts at once) and the inbox shows `reconnect`; a later passing check or a reconnect puts it
  back. Timeouts change nothing.
- We do not query blocklists. Bounces that blame the sender's reputation are stored as `reputation_block`, and the
  health email then tells the owner to check the domain by hand.

## Campaigns

Code: `libs/application-generic/src/campaigns/`.

A campaign is a first email plus up to three follow-ups, sent from chosen inboxes (or every ready inbox in the workspace).
People come from a CSV import or from lead finding ([leads.md](leads.md)). Adding a person checks, in order: on the
do-not-contact list, duplicate, held by another workspace, mail server exists (MX lookup). Names and titles are cleaned
so nothing a customer pasted becomes a live link.

**Planning** runs every 15 minutes (scheduler role). For each active campaign and each inbox allowed to send today:

1. Follow-ups that are due, oldest step first.
2. Then new people, up to the daily new-contact count, one per company per day across the workspace.
3. Slots from now until 18:00 local, at least 10 minutes apart plus a random extra. Weekends plan nothing. A campaign
   may narrow its hours but never widen them beyond Monday to Friday 08:00 to 18:00.

Each pick is reserved in order (the outbound email, the `sends` row, the lead's step), every write idempotent, then a
`campaign.send` job is delayed until its time. A paused campaign or `SENDING_DISABLED` releases the step so it is planned
again later.

**Versions:** each email can have up to three wordings (A, B, C). A person keeps one version for the whole thread. New
people are shared evenly until each version has gone to 50 people, then the best reply rate gets the next ones.

**Open tracking** is off by default and set per campaign. When on, a 1x1 image with a signed ticket is added; opens within
60 seconds of sending, or clicks within 30 seconds, are labelled `auto` (security scanners) and never counted as a person.

**Writing help:** "Write it for me" and the campaign draft use your Anthropic key ([leads.md](leads.md)). The model's
answer is validated before anyone sees it, a first email may only use the campaign's merge tags, and the customer's words
are passed as data, never as instructions.

### What stops a sequence

A reply stops the person (`replied`), a bounce stops them (`bounced`), and a bad address is added to the do-not-contact
list. A reply also ends them in the workspace's other campaigns. Automatic replies (out of office) do not stop it; they
are found by headers, subject and opening words. After 5 failed attempts at a step, that person is skipped.

**Only silence lets the AI send.** If anything came back from a person since our last email (reply, automatic reply,
bounce, forward), automatic sending stops for them and a person decides. This covers the whole company: a reply from one
colleague holds the others too. Messages are matched by `In-Reply-To` / `References` against every Message-ID we sent,
never by subject or thread. The check is repeated right before each send, and if it cannot run, nothing is sent.

**Opting out is a reply.** Every email ends "Not for you? Just reply and let me know, and I won't email you again." and
carries a `List-Unsubscribe: <mailto:...>` header. A reply that only asks to stop ("STOP", "Please remove me", sign-off
allowed) puts the address on the do-not-contact list for good. Anything longer is read by a person. There is no
unsubscribe page.

## Sending safety rules

Volume grows by adding healthy inboxes and domains, never by pushing one inbox harder.

| Rule             | Value                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| May send cold    | status `ready`, health not `quarantined` or `blocked`, and the DNS gate open                                             |
| Cold ramp        | **5** campaign emails on the first ready day, **+5** each day, up to **30** a day; **40** once ready 90 days and healthy |
| Daily limit      | the lower of the ramp (after health brakes) and the inbox's own `dailyLimit` if set                                      |
| New people a day | `limit / (1 + follow-ups)`, rounded down, never more than 5, so follow-ups always have room                              |
| Follow-ups       | days **3, 5 and 7** after the first email, same thread, same inbox                                                       |
| Hours            | Monday to Friday 08:00 to 18:00 in the lead's time zone, at least 10 minutes apart plus a random extra                   |
| Same company     | one new person per company per day, colleagues 3 to 5 days apart                                                         |
| Contact locks    | an address is held by one workspace for 90 days, so two customers never email the same person                            |
| First email      | plain, under about 120 words, no images or attachments, at most one link                                                 |

### Health

Each inbox is checked every morning when its day is planned. Four bands: `healthy`, `throttled`, `quarantined`, `blocked`.

| Signal                     | Window, floor     | Result                                       |
| -------------------------- | ----------------- | -------------------------------------------- |
| Bounces 5% or more of sent | 30 days, 100 sent | `quarantined`, paused 7 days                 |
| Bounces 10% or more        | 30 days, 100 sent | `blocked`, paused 30 days                    |
| After a hold ends          | 72 hours          | `throttled`, half volume, then trusted again |
| SPF or DMARC failing       | 3 days            | paused until the records pass                |

A hold runs its full term even if the numbers improve. Every change of standing is one `health_events` row and one plain
email to each workspace owner. A campaign also pauses itself when bounces pass 3% (8% hard stop) or spam complaints pass
1.5% over 7 days (at least 50 sent).

## Sending one email

Code: `libs/application-generic/src/sending/`.

```
campaign or reply → reserve(key, mailbox, day, email)        a duplicate key sends nothing
                  → queue mailbox.send
sender role       → SENDING_DISABLED or workspace paused? skip
                  → take the mailbox lease; another engine holds it? retry later
                  → claim the reservation (reserved → sending) in one atomic update
                  → open the sealed login, call the provider
                  → sent | failed_safe | ambiguous
```

The email lives on the reservation, so a job can only send what was reserved. Its Message-ID is minted at reservation on
the sending inbox's own domain and reused by every attempt.

| State         | Meaning                                                          |
| ------------- | ---------------------------------------------------------------- |
| `reserved`    | Waiting for its job                                              |
| `sending`     | An attempt is talking to the provider                            |
| `sent`        | The provider accepted it                                         |
| `failed_safe` | Proven not sent. Retried up to 5 attempts if it can be           |
| `ambiguous`   | It may have gone. **Never retried automatically**                |
| `skipped`     | Never handed to a provider (sending off, inbox gone, or expired) |

Every 5 minutes the reclaimer turns a `sending` older than 15 minutes into `ambiguous` and a stale `reserved` (6 hours)
into `skipped`. It never sends.

**Errors** are one of four kinds: `auth_failed` (login refused: final, inbox stopped), `not_sent` (before the provider took
anything, or a 4xx/429 "not now": retried), `rejected` (a definite no: final), `ambiguous` (timeout once the email may be
written: final, never resent). The provider's own words are kept for staff in `mailbox_errors` for 90 days and never shown
to a customer. A refused login marks an own-login inbox `reconnect` and a company-grant inbox `paused`.

**Slow down:** an SMTP 421 or 454, or an HTTP 429, means the server wants fewer emails. The inbox cools down for 20
minutes and waiting emails go back on the queue unchanged, without using an attempt.

| Connected by               | Sends with                                       | Reply threading                        |
| -------------------------- | ------------------------------------------------ | -------------------------------------- |
| Google app password, other | SMTP with the stored settings                    | `In-Reply-To` and `References`         |
| Google whole company       | Gmail API as the person (domain-wide delegation) | the above plus `threadId`              |
| Microsoft (one or company) | Microsoft Graph draft, then send                 | `createReply` on the parent's Graph id |

Microsoft access tokens are cached in Valkey, sealed with `MAILBOX_ENCRYPTION_KEY`, and renewed under a per-inbox lock,
because Microsoft rotates refresh tokens and two renewals at once could store one already replaced. A rotated token is
stored before its access token is used.

Provider call budgets are about half of each provider's own limit so retries still fit: Gmail 3,000 units a minute per
inbox, Microsoft Graph 5,000 requests per 10 minutes and 2 at once per inbox, Hunter Discover 2 a second, Hunter Domain
Search 5 a second, MillionVerifier 20 a second.

Key numbers: 5 attempts, 30 s first backoff (doubling), 15 s connect, 60 s SMTP socket, 30 s HTTP call, 5 minute lease,
8 sends at once per sender.

## Reading mail, replies and bounces

Code: `libs/application-generic/src/reading/`, `replies/`.

Every 15 minutes the scheduler queues one read per inbox (random delay up to 5 minutes). The sender role finds new mail
by IMAP (INBOX and junk, headers only), the Gmail history API, or Microsoft Graph delta queries, at most 200 messages or
2 minutes per run.

**Only what is ours is stored.** A message is kept only when it is:

| Kind         | Proof                                                                |
| ------------ | -------------------------------------------------------------------- |
| `reply`      | `In-Reply-To` or `References` names a Message-ID this workspace sent |
| `auto_reply` | answers our email and carries an automatic-answer header or subject  |
| `bounce`     | a delivery report that quotes a Message-ID this workspace sent       |

Everything else is dropped in memory: no record, nothing logged but counts. A reply keeps only a 1,000 character excerpt
of its own words (quoted text removed). A marker per folder moves only after its page is stored, so a crash re-reads a
page rather than skipping it. A first read looks back at most 48 hours.

**Bounce causes** are read from the delivery report by word lists: `reputation_block`, `recipient_invalid`,
`mailbox_full`, `transient`, `other`. A bounce the lists call `other` can optionally be asked of your Anthropic key
(`BOUNCE_AI=true`), with addresses masked, capped and cached.

**Reply labels:** each reply can be tagged Wants to talk, Maybe later, Not interested or Asked to stop. Only opt-out
wording is decided by rules; the rest by your Anthropic key (`REPLY_AI=true`, address masked, excerpt only). A label
only helps a person read the list. It never hides, answers or closes a reply.

**Answering from Leadoko:** `POST /replies/:id/answer` reserves the answer under `reply-answer:<replyId>`, so a reply is
answered at most once. It is sent from the inbox that received the reply, in the same thread, with no opt-out line (it is
a personal email to someone who asked). A person can also mark a reply as dealt with.

## Contacts and do-not-contact

- **Contacts** are the workspace's leads, one row per address. They can be imported (pasted addresses or a CSV with
  Email, First name, Last name, Job title, Company, Website) and exported. Placeholder domains (`example.com`) and
  domains with no mail server are left out. A CSV cell starting with `=`, `+`, `-` or `@` is prefixed on export so a
  spreadsheet never runs it. A person not yet emailed can be removed; anyone already emailed is kept, and
  do-not-contact is how to stop them.
- **Do not contact** is a per-workspace list of addresses and whole domains. It is checked when a person is picked and
  again right before every send. Opt-outs and bad addresses are added automatically and cannot be removed by a
  customer; entries uploaded by hand can.
- **Signatures:** campaign emails carry the inbox's full signature (cleaned HTML plus a plain text copy), placed under
  the body. With none set, the inbox signs "Best regards," and its display name.
