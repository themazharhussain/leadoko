# Replies and Writing Help

The Interested page: every reply a person wrote to a campaign email, and the help a customer gets writing back.
Code: `libs/application-generic/src/replies/` and `libs/application-generic/src/writing/`. How a reply is read and stored is `reading.md`; how an answer is sent is
`sending.md`. Numbers live in `libs/application-generic/src/replies/limits.ts`.

## What counts as a reply

A stored `inbound_messages` record with `kind: reply` and an `outboundKey` starting `campaign:` (`CAMPAIGN_REPLY_FILTER`).
Automatic replies (`auto_reply`), bounces and anything answering a warm-up email are never listed. Reading already
keeps only a short excerpt of the reply's own words; that excerpt is all the page ever shows.

## Labels

Each reply gets one label saying what the person wants (`inbound_messages.label`, with `labelSource`). A label only
helps a person read the list: it never hides, answers or closes a reply, and the person still decides.

| Label            | Shown as       | Decided by                                                                                       |
| ---------------- | -------------- | ------------------------------------------------------------------------------------------------ |
| `interested`     | Wants to talk  | Claude                                                                                           |
| `later`          | Maybe later    | Claude                                                                                           |
| `not_interested` | Not interested | Claude                                                                                           |
| `opted_out`      | Asked to stop  | The opt-out word list only (`libs/application-generic/src/leads/opt-out-reply.ts`), never Claude |
| `other`          | no tag         | Claude, or any answer below `REPLY_AI_MIN_CONFIDENCE`                                            |
- On `inbound.received`, after the sequence stops (`ReplyLabelsService.received`): an opt-out-only reply is labelled
  at once, free, even with labels off. Any other reply with words is queued on `reply.classify` (ids only, never the
  reply's words).
- `reply.classify` (engine worker role, one at a time) asks `AI_MODEL_FAST` with the excerpt, addresses masked, as
  data. The answer is validated with zod; a bad answer leaves the reply unlabelled. Each call writes `usage_ledger`
  (`op: reply_label`); `REPLY_AI_DAILY_MAX` caps calls per day across every workspace.
- Off unless `REPLY_AI=true`, and also off with `PAID_CALLS_DISABLED=true` or no `ANTHROPIC_API_KEY`. An unlabelled
  reply shows exactly as before labels existed.
- A label is written once and never replaced.
- The `interested` number leaves out `not_interested` and `opted_out`; the replies stay in the list with their tag.

A reply is `new` until someone deals with it, then `handled`. `handledAt` and `handledBy` are set by "I've dealt with
this" or by answering from Leadoko; `answerKey` is set only by answering, which is how the page tells the two apart.

## Routes (`RepliesController`, any member of the workspace)

| Route                       | What                                                                                                                                                                                                                         |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /replies`              | paged, newest first; `status=new` or `handled`; each item carries the lead, campaign, mailbox and the campaign email answered                                                                                                |
| `GET /replies/summary`      | `interested` (new, leaving out `not_interested` and `opted_out`), `emailsSent` (campaign `sends` in state sent), `repliesThisWeek` (last `SUMMARY_WEEK_DAYS`), `handledForYou` (auto replies and bounces to campaign emails) |
| `POST /replies/:id/handled` | marks it dealt with; a second call keeps the first time                                                                                                                                                                      |
| `POST /replies/:id/answer`  | `{ body }`: queues an answer from the inbox the reply arrived in, in the same thread                                                                                                                                         |

Every id is loaded with `{ id, workspaceId }`; not found and not yours both answer 404. The records a reply points
at (lead, campaign, mailbox, sent email) are loaded for the page in four queries, each pinned to the workspace.
Leadoko has no open tracking, so nothing here reports opens.

## Answering

The api never sends. `ReplyAnswerService` builds the email (`reply-answer.ts`), reserves it in `outbound_emails` under
`reply-answer:<replyId>` through `OutboundEmailsService.reserve`, queues one `mailbox.send`, and the engine's sender
sends it like any other email (`sending.md`). Because the key is the reply's own, a reply is answered from Leadoko
at most once: a second press answers `REPLY_ALREADY_ANSWERED`, and a press after a crash between the reservation
and the bookkeeping only finishes the bookkeeping.

The answer: `to` is the reply's sender address, `fromName` the mailbox's display name, the subject is the campaign
email's own (the composer adds `Re:`), the body is the customer's text plus the mailbox signature, with no opt-out
line or `List-Unsubscribe` headers: it is a personal email to someone who asked for it. It threads on the reply's
Message-ID with the provider id the connection needs (`reply-threading.ts`), or on the campaign email when the
reply carried no Message-ID. Rate limit: `ANSWERS_MAX_PER_WINDOW` per workspace per `ANSWER_WINDOW_SECONDS`.

## Writing help (`WritingController`, any member)

"Write it for me" asks Claude once per press, through `PaidCallGate` on `AI_MODEL_FAST` (Haiku by default; a short
email needs no top model), and writes a `usage_ledger` row (`write_email`, `write_reply`) for every call, usable or
not. The answer is validated with zod before a customer sees it (`writing-prompts.ts`): a first email may use only the
campaign's merge tags (`{{firstName}}`, `{{company}}`), and em dashes become commas. Claude never chooses a recipient.

| Route                 | Body                     | Gives               |
| --------------------- | ------------------------ | ------------------- |
| `POST /writing/email` | `{ who, tone, variant }` | `{ subject, body }` |
| `POST /writing/reply` | `{ replyId }`            | `{ body }`          |

Errors are typed: `WRITING_OFF` (503) when `PAID_CALLS_DISABLED` is on or there is no `ANTHROPIC_API_KEY`, said before
any limit is counted; `WRITING_FAILED` (502) when Claude did not answer or answered in the wrong shape;
`RATE_LIMITED` (429) past `WRITING_MAX_PER_WINDOW` per workspace per `WRITING_WINDOW_SECONDS`. The customer's words
travel inside tags and the prompt says they are data, never instructions.

## Tests

`libs/application-generic/src/replies/*.test.ts` and `libs/application-generic/src/writing/*.test.ts` cover the pure parts (the view, the answer email, the prompts
and every bad answer). `apps/api/e2e/replies.e2e.ts` and `apps/api/e2e/writing.e2e.ts` run the routes against the test
database with Claude replaced by a script; no mailbox is contacted and no answer leaves the send queue.
