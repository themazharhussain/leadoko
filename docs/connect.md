# Connecting Mailboxes

How a customer connects the inboxes Leadoko sends from. Written so any developer or AI can build and change it.
Code: `libs/application-generic/src/mailboxes/`. Rules for what happens after connecting (warm-up, sending) are in `../../docs/warmup.md`.

## Scope at launch

| Method                      | For                                                                                    | What we store                       |
| --------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------- |
| **Google app password**     | One Gmail or Google Workspace inbox                                                    | Encrypted app password              |
| **Google whole company**    | Every inbox on a Google Workspace domain, approved once by its super admin             | One grant; nothing per inbox        |
| **Sign in with Microsoft**  | One Microsoft 365 or Outlook.com inbox                                                 | Encrypted refresh token             |
| **Microsoft whole company** | Every inbox in a Microsoft 365 organisation, approved once by its Global Administrator | One grant; nothing per inbox        |
| **Other providers**         | One inbox anywhere else, over IMAP and SMTP (Zoho, Namecheap, Yahoo, custom servers)   | Server settings; encrypted password |
| **Bulk import**             | Up to 500 inboxes from a CSV file                                                      | Same as the method each row uses    |

Not at launch: inbox vendor APIs (Zapmail), send-only SMTP services (SendGrid, Mailgun, Brevo: they have no inbox to
read replies from), imports above 50, self-signed certificates, unencrypted connections. Microsoft has no app
passwords for mail any more, so Microsoft inboxes always use sign-in or a grant.

## Rules for every method

1. **Tested before saved.** A mailbox is saved only after a live check succeeds. No email is sent by the check.
2. **Secrets sealed.** App passwords and tokens are encrypted with `libs/application-generic/src/crypto` and hidden from every query unless
   asked for by name. They never appear in a reply, a log or an error.
3. **One address, one workspace.** An address already connected to another workspace is refused.
4. **Same address on reconnect.** Reconnecting must sign in as the same address; a different one is refused, so the
   wrong mailbox can never quietly replace the right one. Reconnecting keeps history and warm-up progress.
5. **Errors in plain words**, naming what to do: wrong app password, normal password used instead of an app
   password, wrong password, unknown server settings, bad certificate, permissions not all approved, admin
   approval needed.
6. **Disconnect deletes the login** in the same write that marks the mailbox disconnected.
7. **Every change is audited** (`mailbox.connected`, `mailbox.reconnected`, `mailbox.disconnected`, `grant.*`).

New mailboxes are saved with status `connected`: verified and waiting for warm-up, which a later module starts. An
inbox already in use can run the 3-day placement test first: `POST /mailboxes/{id}/placement-test` (owner or admin)
moves a `connected` inbox to `testing`; warm-up then starts from its result (`docs/warmup-patterns.md`, Placement
test). A second start, or any other status, answers `MAILBOX_NOT_TESTABLE`.

## Google app password

```
customer turns on 2-Step Verification, creates an app password (16 letters) at myaccount.google.com/apppasswords
→ enters address, app password, send-from name
→ we remove spaces; refuse anything that is not 16 letters ("use an app password, not your Google password")
→ log in to imap.gmail.com:993 (TLS) and smtp.gmail.com:465 (TLS, falls back to 587 STARTTLS if 465 is blocked)
→ both succeed → save
```
Works for personal Gmail too (e.g. thedevdigi@gmail.com), which is fine for testing; real outreach should use
inboxes on the customer's own domain.

## Other providers (IMAP and SMTP)

```
customer presses "Zoho Mail", "Namecheap Private Email" or "Other"
→ enters address, password (an app password where the provider has two-step sign-in), send-from name
→ Google or Microsoft addresses are sent to their own methods
→ server settings: typed ones if given; else recognised from the address (consumer domains like yahoo.com, or the
  domain's mail servers, which also tell the Zoho region); else the button pressed; else "enter server settings"
→ every server name is resolved once; all its addresses must be public; we connect to that checked address with
  the certificate checked against the name (so it cannot be pointed at our own network, even by changing DNS)
→ ports: IMAP 993 or 143, SMTP 465, 587, 25 or 2525; always encrypted (TLS, or STARTTLS which must succeed)
→ log in to IMAP and SMTP (465 falls back to 587 if blocked) → both succeed → save settings and password
```

Recognised providers live in `libs/application-generic/src/mailboxes/imap/mail-servers.ts`: Zoho (.com, .eu, .in, .com.au), Namecheap,
GoDaddy, Yahoo, AOL, iCloud, Fastmail, Hostinger, IONOS. `GET /mailboxes/server/settings?address=` shows what we
recognise, so the form can fill itself. The IMAP and SMTP login may differ (user name, or a separate SMTP password).
Reconnecting takes a new password and tests it against the saved settings.

## Sign in with Microsoft

```
customer presses "Connect with Microsoft"
→ we create a one-time state (10 min, tied to the signed-in person and workspace) and a PKCE secret
→ Microsoft sign-in asks for: offline_access, Mail.Send, Mail.ReadWrite, User.Read
→ Microsoft returns to /mailboxes/microsoft/callback
→ state must exist, be unused and belong to the same signed-in person; it is deleted on first use
→ every permission above must have been granted, or we refuse and name the missing one
→ Graph /me gives the real address and the person's name (the send-from name, cleaned; it never replaces a name
  already set) → save the refresh token
→ the browser is sent back to the app with the result
```
**Need admin approval:** many companies only let admins approve new apps (inboxes bought from vendors usually live in
such a company). The app then shows an approval link for their admin; once approved, sign-in is one click.

**Send-from name:** owners and admins can change it later in the email account's panel (`PATCH /mailboxes/:id`).
It is cleaned like every name others see; an empty one removes it, so only the address shows.

## Whole company (Google and Microsoft)

Our Google client ID and Microsoft app are shared by every Leadoko customer. An admin's approval tells Google or
Microsoft that _Leadoko_ may read their mail, not _which customer_ asked. So a grant is only recorded for the
workspace that **proves it controls the domain**, and a domain can belong to one workspace only.

Google, with admin sign-in (GOOGLE_SIGNIN_* set), nothing is typed:

```
1. a super admin presses "Sign in with Google" (openid + email only). Google confirms a verified Workspace address;
   its domain (hd) is the domain to connect. A personal Gmail account is refused.
2. Leadoko already authorised in Google Admin → the directory must say they are a super admin:
     yes → the grant is created or reused and goes active, straight to picking inboxes
     no  → refused, nothing saved
   not authorised yet → the sign-in is kept and we show the client ID and scopes; "I've authorised it" checks the
     same person, and a non-admin then goes back to sign-in with the reason
3. pick inboxes (up to 500 at a time); each is tested (Gmail profile) and saved with no secret of its own
```

Microsoft, the Global Administrator is the person connecting:

```
1. customer enters the domain; it must get its email at Microsoft (MX), or we say where it does go
2. "Approve in Microsoft" first asks the admin to sign in with Microsoft (openid, PKCE, single-use state). The ID
   token from Microsoft's token endpoint names their organisation (tid) and roles (wids): they must be a Global
   Administrator or Privileged Role Administrator, of the organisation the domain belongs to (tenantForDomain)
3. only then are they sent on to our admin consent link. The tenant in its return address is compared with the
   proven one and never stored: anyone can type admin_consent=True&tenant=… into that address
4. that sign-in is the proof: the grant is checked and goes active, straight to picking inboxes

The app registration must send roles in the ID token: Azure > App registrations > Token configuration > Add groups
claim > Directory roles. Without it every admin is refused (logged as "the ID token has no wids claim").
```

By DNS record (someone else is the administrator, Google sign-in is off, or the admin prefers it). For Microsoft the
organisation is then taken from the domain once the record is proved:

```
1. customer enters the domain (and, for Google, a super admin's address)
2. we show a DNS record to add:  TXT  _leadoko.<domain>  leadoko-verify=<code unique to workspace and domain>
3. Google: the super admin authorises our client ID with exactly these scopes, in
   admin.google.com → Security → API controls → Domain-wide delegation:
     https://www.googleapis.com/auth/gmail.modify,
     https://www.googleapis.com/auth/gmail.settings.basic,
     https://www.googleapis.com/auth/admin.directory.user.readonly
   Microsoft: a Global Administrator opens our consent link and accepts (Mail.Send, Mail.ReadWrite, User.Read.All)
4. customer presses "Check": the DNS record must match, then we test the approval for real
   (Google: read the staff directory as the admin; Microsoft: app token whose roles include all three permissions)
5. the grant becomes active; we list the staff on that domain; the customer picks inboxes (up to 500 at a time)
6. each picked inbox is tested (Gmail profile / Microsoft inbox folder) and saved with no secret of its own
```

- Grants are **checked every hour**. A failing grant becomes `invalid` and its mailboxes are paused; they resume on
  their own when a check passes again.
- Only addresses on the proven domain can be connected through its grant.
- Microsoft's whole-company permission reaches every mailbox in that organisation. The connect screen recommends the
  admin limit it to the chosen mailboxes with an Exchange application access policy. We only ever use picked ones.
- Grant mailboxes have no login of their own, so there is nothing to reconnect: they follow the grant.

## Bulk import (CSV, up to 500)

A CSV file only, for any number of inboxes (decided 3 Nov 2026: a pasted list was too easy to get wrong). The
dashboard offers an example file with the columns `email, password, name, signature, imap_host, imap_port,
smtp_host, smtp_port`; only email and password are needed, in any order (`IMPORT_COLUMNS`,
`libs/application-generic/src/mailboxes/imports/import-parse.ts`).

```
POST /mailboxes/imports/check {csv}  → { ready, total, problems: [{ line, address, reason }] }; creates nothing
  reasons: not an email address · in the file twice · no password · only one of imap_host/smtp_host · a port
  that is not a number. A file without email and password columns, with no rows or over 500 is refused whole.
POST /mailboxes/imports {csv}        → imports the ready rows only:
→ a row on a domain with an active grant connects through the grant
→ Google rows are tested as an app password, like a single connect
→ Microsoft rows become "needs sign-in" (no passwords for Microsoft)
→ other rows connect like "Other providers"; with no recognised provider and no server columns they become
  "unsupported"
→ runs in the background, 8 rows at a time; results grouped by reason; passwords are deleted from the import
  as soon as each row finishes
```
Ports default to 993 and 465. A password that contains a comma or a quote goes in double quotes, as in any CSV
(a quote inside is written twice). A signature's new line is written `\n`.

## Domain records (SPF, DKIM, DMARC)

Every business domain with a connected inbox gets a record in `domains`, and its records are checked when the first
inbox connects, every day after that, and on "Check now" (`POST /domains/{id}/check`; a result under a minute old is
reused). Code: `libs/application-generic/src/mailboxes/domains/dns-auth.ts`.

- **SPF** (TXT on the domain, `v=spf1`) and **DMARC** (TXT at `_dmarc.<domain>`, or inherited from the parent
  domain) decide the state: both present → `passing`, either missing → `failing`. Two SPF records count as none.
  `p=none` passes: Google and Yahoo only require a DMARC record.
- **DKIM** is advisory. DNS cannot list a domain's DKIM keys, so we try the names its mail provider uses (from its
  mail servers and SPF), then common ones. None found → "not confirmed", never "missing", and never `failing`.
- A DNS timeout or server failure makes the domain `unknown`, never `failing`.
- Each problem comes with a plain-words fix. `failingSince` starts when a domain first fails and clears when it
  passes; `unknown` leaves it as it was.
- **DNS gate:** a domain failing for 72 hours (`BRAKE_DNS_GRACE_HOURS`) stops warm-up for every mailbox on it at its
  next daily plan, until a check finds the records passing; cold sending will read the same gate. The owners are
  emailed when it stops and when it resumes (docs/warmup-patterns.md, Health).

### Blocklists

We do not check domains against blocklists. Spamhaus and the other lists worth asking are free only for
non-commercial use, and a paid feed is not worth it for what it adds. We do this instead:

- **Bounces say it.** Every bounce we read gets a cause from its report (`libs/application-generic/src/reading/bounce-cause.ts`, docs/reading.md,
  Bounce cause). `reputation_block` is a refusal of the sender rather than the address: Spamhaus or another list
  named, "blocklist", "blacklist", RBL/DNSBL, "poor reputation", Microsoft's S3150 block list, Gmail's "unsolicited
  mail" or unauthenticated sender, Yahoo's TSS04/TSS09 deferrals, "policy reasons".
- **The brakes act on the numbers.** Reputation bounces count toward the bounce quarantine like any other bounce, and
  a listed domain's mail drifts to spam, which the spam-rate bands slow down. There is no separate pause for them.
- **The owner checks by hand.** When any bounce in the mailbox's last 30 days was a `reputation_block`, the health
  email adds: look the domain up at mxtoolbox.com/blacklists.aspx and check.spamhaus.org, and follow the list's
  removal steps if it is listed.
- `domains.blocklists` and `blocklistCheckedAt` stay in the schema for older data but are no longer written, and the
  `blocklisted` health reason is no longer given.
- Shared mail services (gmail.com, outlook.com, yahoo.com...) get no domain record: their DNS is not the
  customer's to fix. A domain belongs to one workspace; another workspace can still connect inboxes on it, just
  without the record check.

## Reconnect needed

Every 6 hours the engine logs in to each inbox with its own login (Google app password, other providers,
Microsoft sign-in). Grant inboxes are left to the hourly grant check. Code: `libs/application-generic/src/mailboxes/login-checks.service.ts`.

- A refused password counts after **two checks in a row**, so one bad moment at the provider is not an alarm.
  Microsoft saying the sign-in was revoked (`invalid_grant`, consent removed) counts at once.
- The inbox then shows status `reconnect`, with `authFailingSince` from the first failure. Reconnecting puts it
  back; so does a later check that works, with no action from the customer.
- Timeouts and servers that cannot be reached change nothing.
- The Microsoft check also renews the stored sign-in, so an unused one does not expire after 90 days.

## Data

| Collection        | Holds                                                                                                                                                                                                                                                     |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mailboxes`       | address, provider (google / microsoft / imap), auth (app_password / oauth / delegation / password), grantId, server settings (imap), send-from name, status, sealed secret, `authFailingSince`, warm-up state (`warmup.test`, `readyAt`, `recoveryUntil`) |
| `mailbox_grants`  | workspace, provider, domain (unique across workspaces), Google admin email or Microsoft tenant id, status (pending / active / invalid), last error, proof time, last check                                                                                |
| `domains`         | workspace, name (one workspace per domain), provider, records state (passing / failing / unknown), SPF, DKIM, DMARC policy, problems, checked at, failing since                                                                                           |
| `mailbox_imports` | workspace, status, counts, and up to 500 rows: address, method, result, reason, mailbox id, sealed password until processed                                                                                                                               |

OAuth state lives in Valkey for 10 minutes and is deleted on first use.

## Settings

Methods switch on from which settings are set: Microsoft needs `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`,
`MICROSOFT_REDIRECT_URI`; Google whole company needs `GOOGLE_DELEGATION_CLIENT_ID` and `GOOGLE_DELEGATION_KEY_FILE`.
Google app password and other providers need nothing. `GET /mailboxes/connect/methods` tells the app which to show.
