# Reading New Mail

How a connected mailbox is checked for new mail, and why almost all of it is never stored. Code: `libs/application-generic/src/reading/`.
Sending is `sending.md`; reply handling is `replies.md` and listens on `inbound.received`.

## Flow

```
scheduler, every 15 minutes (mailbox.poll-plan, one BullMQ job scheduler for all engines)
  → one mailbox.poll per mailbox not paused or reconnect, job id mailbox + slot, random delay up to 5 minutes
sender role (the only code that talks to providers)
  → take or renew the mailbox lease (shared with sending); another engine holds it → retry later
  → reader for how it was connected: IMAP, Gmail API or Graph
  → page by page: headers only → is it ours? → store ours → move the marker (only while the lease is ours)
  → at most 200 messages or 2 minutes per run; the rest is read next slot
inbound.received { workspaceId, inboundId } per stored message (worker role): reply handling picks it up
```

## What is ours

Decided by `relevance.ts` (pure). A message is stored only when it is:

| Kind         | Proof                                                                                  |
| ------------ | -------------------------------------------------------------------------------------- |
| `bounce`     | a delivery report whose headers or first 64 KB quote a Message-ID this workspace sent  |
| `auto_reply` | answers our email (as a reply does) and carries an automatic-answer header or subject  |
| `reply`      | `In-Reply-To` or `References` names a Message-ID in this workspace's `outbound_emails` |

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
`threadId`, Message-ID and References).

## Providers

| Connected by                    | New mail found by                                                                                                         | Marker (`mailboxes.sync`)                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Google app password, other IMAP | INBOX and the junk folder (SPECIAL-USE `\Junk`, else a known name); UIDs past the stored UIDNEXT, headers only, read-only | `imapInbox`, `imapJunk`: path, UIDVALIDITY, UIDNEXT |
| Google whole company            | `history.list` (messageAdded) from the stored id, then `messages.get` format=metadata                                     | `gmailHistoryId`                                    |
| Microsoft (one or company)      | delta query on Inbox and JunkEmail, immutable ids; then each new message's `internetMessageHeaders`                       | `graphInboxLink`, `graphJunkLink`                   |

## Markers

- A folder's first read (no marker yet) reads mail that arrived since the mailbox was connected (its `createdAt`),
  never more than 48 hours back (`FIRST_READ_LOOK_BACK_MS`, the delivery check's look-back) so a reply that
  landed before the first check is still found. It is an ordinary read: the same relevance
  filter, the same 200 messages or 2 minutes per run, and storing is idempotent.
  - IMAP: `UID SEARCH SINCE` the day before (SINCE is a whole day in the server's timezone; imapflow sends
    `YOUNGER` instead to a server that advertises WITHIN), messages older than the connect time dropped by internal
    date; the marker starts at the lowest UID found and moves as usual, so a long backfill continues next run. A
    server that refuses the search, or finds nothing, starts from UIDNEXT.
  - Gmail: the current `historyId` is taken first, then `messages.list` `after:<connect time> {in:inbox in:spam}`
    reads the newest messages up to the run's limit and the marker is that `historyId`. One run's worth only: a
    Gmail search cannot be resumed, and the newest mail is what replies still need.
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

## Numbers

All in `libs/application-generic/src/reading/limits.ts`: every 15 minutes, up to 5 minutes jitter, 200 messages and 2 minutes per run, a first
read looks back at most 48 hours, pages of 50, 10 header reads at once, 1,000-character excerpt, 64 KB bounce scan,
4 mailboxes at once per sender.
