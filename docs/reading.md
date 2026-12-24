# Reading New Mail

How a connected mailbox is checked for new mail, and why almost all of it is never stored. Code: `libs/application-generic/src/reading/`.
Sending is `sending.md`. What a seed does with a warm-up email is under Seed actions below; reply handling comes
later and also listens on `inbound.received`.

## Flow

```
scheduler, every 15 minutes (mailbox.poll-plan, one BullMQ job scheduler for all engines)
  → one mailbox.poll per mailbox not paused or reconnect, job id mailbox + slot, random delay up to 5 minutes
sender role (the only code that talks to providers)
  → take or renew the mailbox lease (shared with sending); another engine holds it → retry later
  → reader for how it was connected: IMAP, Gmail API or Graph
  → page by page: headers only → is it ours? → store ours → move the marker (only while the lease is ours)
  → at most 200 messages or 2 minutes per run; the rest is read next slot
inbound.received { workspaceId, inboundId } per stored message (worker role): a warm-up email plans its seed actions,
  other kinds are only acknowledged until reply handling exists
```

## What is ours

Decided by `relevance.ts` (pure). A message is stored only when it is:

| Kind              | Proof                                                                                  |
| ----------------- | -------------------------------------------------------------------------------------- |
| `warmup_received` | `X-Ref-Code` names a `warmup_messages.token` sent to this very seed                    |
| `bounce`          | a delivery report whose headers or first 64 KB quote a Message-ID this workspace sent  |
| `auto_reply`      | answers our email (as a reply does) and carries an automatic-answer header or subject  |
| `reply`           | `In-Reply-To` or `References` names a Message-ID in this workspace's `outbound_emails` |

A delivery report is `multipart/report; report-type=delivery-status`, or mail from mailer-daemon, postmaster or
Exchange's `MicrosoftExchange…` sender. An automatic answer has `Auto-Submitted` (anything but `no`), `X-Autoreply`,
`X-Autorespond` or `Precedence: auto_reply`; an out-of-office subject counts only because it already answers ours.

Everything else is dropped in memory: no record, nothing about it logged, only counts. Our own sent copies are
dropped too. Bodies are never fetched to decide, except the capped bounce slice above, and a reply keeps only a
1,000-character excerpt of its own words (quoted text removed; Graph's `bodyPreview`).

### Bounce cause

A stored bounce gets `bounceCause` from the same capped slice (`bounce-cause.ts`, pure): `reputation_block` (the
sender was refused: a blocklist, reputation, spam filter or sender policy), `recipient_invalid`, `mailbox_full`,
`transient` (greylisting, try later, any 4.x.x) or `other`. Five causes, read by phrase and status code
instead of a model. Only the report counts: the bounce's own headers and the quoted original email are skipped, so a
spam-filter stamp or our own words never decide it. The text itself is never stored; a bounce whose slice could not be
read has no cause. The health brakes count `reputation_block` bounces for the owner's alert (docs/connect.md,
Blocklists). `bounceCauseSource` says who decided: `rules` (the word lists) or `ai`.

A bounce the word lists call `other` may be asked of Claude: pick one of the same five causes, each described in
plain words, with a confidence; an answer below 0.8 changes nothing. It is off unless `BOUNCE_AI=true`, and also off with
`PAID_CALLS_DISABLED=true` or no `ANTHROPIC_API_KEY`; then, or when anything fails, the word-list cause stands and
reading never waits or fails for it.

- off the read path: after the bounce is stored, intake queues `bounce.classify` (worker role, one at a time) with
  only the report part, email addresses replaced by `<address>`, trimmed to 1500 characters. The job is deleted when
  done (a failed one after a day), so that text never stays in Valkey
- never paid twice: the answer is cached in Valkey for 30 days under a hash of the masked report (an unsure or invalid
  answer is cached too), and a lock stops two jobs asking about the same report at once
- capped: at most `BOUNCE_AI_DAILY_MAX` (500) questions a day across the platform; past it the word-list cause stands
- `AI_MODEL_FAST` (default `claude-haiku-5-5`), thinking off, low effort, at most 200 output tokens, 10 s timeout;
  the answer is structured output validated with zod. A refusal, cut-off or unknown cause keeps the word-list cause
- it only replaces `other`, never a cause the word lists were sure of. Each call is logged with its tokens (there is
  no `usage_ledger` yet)

`inbound_messages` (workspace of the receiving mailbox) is unique on mailbox + provider message id, so reading the
same message again stores nothing new. It keeps the ids a later reply needs to thread (`replyToFor`: Graph id, Gmail
`threadId`, Message-ID and References). Warm-up records expire after 90 days. A warm-up landing also sets
`warmup_messages.placement` on the client's record, found by token across workspaces; only the first landing counts.

## Providers

| Connected by                    | New mail found by                                                                                                         | Marker (`mailboxes.sync`)                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Google app password, other IMAP | INBOX and the junk folder (SPECIAL-USE `\Junk`, else a known name); UIDs past the stored UIDNEXT, headers only, read-only | `imapInbox`, `imapJunk`: path, UIDVALIDITY, UIDNEXT |
| Google whole company            | `history.list` (messageAdded) from the stored id, then `messages.get` format=metadata                                     | `gmailHistoryId`                                    |
| Microsoft (one or company)      | delta query on Inbox and JunkEmail, immutable ids; then each new message's `internetMessageHeaders`                       | `graphInboxLink`, `graphJunkLink`                   |

Placement: Gmail `SPAM` is spam, `INBOX` with a Promotions/Updates/Social/Forums label is a tab, else inbox. Graph
JunkEmail is spam, Inbox with `inferenceClassification` "other" is a tab, else inbox. IMAP: the junk folder is spam,
INBOX is inbox (Gmail's tabs are not visible over IMAP).

## Markers

- A folder's first read (no marker yet) reads mail that arrived since the mailbox was connected (its `createdAt`),
  never more than 48 hours back (`FIRST_READ_LOOK_BACK_MS`, the delivery check's look-back), so a warm-up email that
  landed before the first check is still found, rescued and answered. It is an ordinary read: the same relevance
  filter, the same 200 messages or 2 minutes per run, and storing is idempotent.
  - IMAP: `UID SEARCH SINCE` the day before (SINCE is a whole day in the server's timezone; imapflow sends
    `YOUNGER` instead to a server that advertises WITHIN), messages older than the connect time dropped by internal
    date; the marker starts at the lowest UID found and moves as usual, so a long backfill continues next run. A
    server that refuses the search, or finds nothing, starts from UIDNEXT.
  - Gmail: the current `historyId` is taken first, then `messages.list` `after:<connect time> {in:inbox in:spam}`
    reads the newest messages up to the run's limit and the marker is that `historyId`. One run's worth only: a
    Gmail search cannot be resumed, and the newest mail is what warm-up and replies still need.
  - Graph: a delta filtered to `receivedDateTime ge <connect time>`, read page by page like any delta round, its
    nextLink stored after each page.
- Gmail 404 on the stored history, Graph 410 or `syncStateNotFound`, or a changed IMAP UIDVALIDITY (or junk folder)
  start that marker again from now (no look-back), logged as a restart.
- A marker moves only after its page is stored, so a crash reads the page again rather than skipping it. A finished
  Gmail read stores Gmail's newest id, so a quiet mailbox never ages past the week of history Gmail keeps.

## Errors

The same classification as sending (`send-errors.ts`). A refused login marks the inbox `reconnect` (a company-grant
inbox `paused`) with `MAILBOX_AUTH_FAILED`. Anything else is `MAILBOX_READ_FAILED`, retried (3 attempts, then the
next slot), with the provider's words in `mailbox_errors` (operation `read`). One message that cannot be read (Gmail
or Graph 4xx for that message, an IMAP FETCH that fails for one UID) is skipped; an outage fails the run instead.

## Seed actions

What a seed does with a warm-up email it received (`../../docs/warmup.md` §4), in `libs/application-generic/src/warmup/` (plan, jobs,
records) and `libs/application-generic/src/reading/actions/` (one interface, one file per provider). Replying is not built yet.

A seed handles each warm-up email in two legs, as in `warmup.md` §4.

```
inbound.received, kind warmup_received (worker role)
  → planSeedActions (pure), with the seed mailbox's fixed persona (hashed from its id; biases each chance and the wait):
      straight away: rescue if it landed in spam (85%, 95% for a client inbox in recovery), then file into "Warm-up"
        (always; 1 minute after a rescue, else now)
      ~7% neglected: nothing more. Otherwise, after a wait of 45 s to 1 hour (mostly short): read 95%,
        important 30% (60% in recovery), star 20%, each a few seconds after the last;
        any of these falling in 22:30–07:30 (seed workspace timezone) waits for a random moment in the hour from 07:30
  → plan stored once on inbound_messages.seedPlan, so a repeat queues the same actions
  → seed.act { workspaceId, inboundId, action } delayed, job id seed-act-{inboundId}-{action}
sender role → seed mailbox lease → the action → seedActions.{action} = { result, at } on the inbound record
```

| Connected by       | Rescue                                                          | Read                | File                                                    | Important               | Star                                                                  |
| ------------------ | --------------------------------------------------------------- | ------------------- | ------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------- |
| Gmail API          | `messages.modify` +INBOX −SPAM                                  | −UNREAD             | +"Warm-up" label (created once) −INBOX                  | +IMPORTANT              | +STARRED                                                              |
| Graph              | `POST messages/{id}/move` to `inbox`, only from Junk Email      | `PATCH isRead=true` | move to the top-level "Warm-up" folder, only from Inbox | `PATCH importance=high` | `PATCH flag.flagStatus=flagged`                                       |
| IMAP (incl. Gmail) | junk → INBOX: UID MOVE; else UID COPY + UID EXPUNGE of that UID | `+FLAGS \Seen`      | INBOX → "Warm-up" (CREATE once), same move rules        | `+FLAGS \Flagged`       | none: recorded `skipped`, so the one flag IMAP has is never set twice |
- Rescue first, then file: filing an email still in spam would find it not in the inbox, so a file job that finds a
  planned rescue not yet recorded tries again after its backoff (on its last attempt it runs anyway).
- A plan stored by an older release (rescue, read, file, and an `ignored` flag) still runs as it was planned, and
  seed.act accepts every action name an older release queued.
- Only the message reading stored is touched, and only after checking it still carries our `X-Ref-Code`: Gmail and
  Graph read the header with the message's labels or folder; IMAP checks the stored UID, then searches the folder
  by Message-ID (else by the token) and checks each hit. A message naming another token is never changed.
- IMAP without UIDPLUS: the original is flagged `\Deleted` and left, because a plain EXPUNGE would also remove the
  person's own deleted mail. After a move the new UID comes from COPYUID, else a Message-ID search; the new folder
  and UID are stored for the next action.
- Each action reads the state first: already out of spam, already read, already filed, already important or already
  starred (in Outlook: flagged, or flagged and completed) is `already_done`; deleted, binned, or moved somewhere else
  by the person is `not_found`. Neither is an error, and neither changes anything.
- Results: a `done` rescue or read sets `warmup_messages.rescued` + `rescuedAt` or `openedAt` on the client's record
  (by token, `acrossWorkspaces`); filing, important and star are recorded on the seed's inbound record only. The first
  result of each action is kept; a job run again returns without calling the provider.
- Errors use the same classification: a refused login marks the seed `reconnect` (`paused` for a company grant) with
  `MAILBOX_AUTH_FAILED`; anything else is `WARMUP_ACTION_FAILED`, retried (4 attempts, 2 minute backoff doubling),
  then recorded as `failed`. The provider's words go to `mailbox_errors` with operation `warmup_action`.
- A seed that is paused or needs reconnecting skips the action (`skipped`).

Numbers for seed actions are in `libs/application-generic/src/warmup/shared/limits.ts`.

## Numbers

All in `libs/application-generic/src/reading/limits.ts`: every 15 minutes, up to 5 minutes jitter, 200 messages and 2 minutes per run, a first
read looks back at most 48 hours, pages of 50, 10 header reads at once, 1,000-character excerpt, 64 KB bounce scan,
4 mailboxes at once per sender.
