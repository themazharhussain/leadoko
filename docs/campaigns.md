# Campaigns, Leads and Cold Sending

How a campaign's emails reach the people in it: the records, the planner, the send job, and what stops a sequence.
Rules: `sending.md` (Cold sending rules), `followup-rules.md`, `outreach.md` §6, §9, §12. Numbers live in `libs/application-generic/src/sending/limits.ts`.

## Records

| Collection      | What                                                                                                                                                                                                                                                                         |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `campaigns`     | name, `sendFrom` (`all`: every ready client inbox in the workspace at plan time, so new ones join by themselves; `chosen`: only `mailboxIds`, the workspace's own; absent reads as `chosen`), `steps` (intro + follow-ups with `offsetDays`), status draft / active / paused |
| `leads`         | one person in one campaign, unique on (workspace, campaign, email); `mailProvider` from the MX lookup at add time; `status` queued / active / replied / bounced / opted_out / finished; `nextStep`, `reservedStep`, `nextDueAt`, `startedDay`                                |
| `sends`         | one row per (campaign, lead, step), unique; the `outbound_emails` reservation under `outboundKey`; `dueAt`; state reserved / sent / skipped / failed                                                                                                                         |
| `suppressions`  | the workspace's do-not-email list: an address or a whole domain, with the reason                                                                                                                                                                                             |
| `contact_locks` | shared: an address is held by one workspace (`heldBy`) for 90 days; the worker's cleanup frees it                                                                                                                                                                            |

Open tracking is off unless a campaign turns it on (`openTracking`, default `CAMPAIGN_OPEN_TRACKING_DEFAULT`); see Open
tracking below.

## Adding people

`POST /campaigns/:id/leads/import` takes CSV text (`CSV_MAX_CHARS`, `CSV_MAX_ROWS`); the header row names the columns.
The `leads.add` queue takes the same person from lead finding (`libs/application-generic/src/leads/lead-add-job.ts`). Both go through
`LeadsService.add`, in this order: suppressed → duplicate → contact lock → MX lookup → insert. Names, titles and
companies go through `cleanText` (no links, markup or invisible characters), so nothing a customer pasted can turn
into a live link in an email.

## Planning (`campaign.plan`, scheduler role, every 15 minutes)

For each active campaign, for each of its inboxes (`libs/application-generic/src/campaigns/send-from.ts`: every ready client inbox in the
workspace when `sendFrom` is `all`, else its `mailboxIds`) that `ColdLimitsService` allows today:

1. follow-ups due before the window closes (`nextDueAt`), oldest step first
2. then new people, at most `newContacts` a day (≤ `COLD_NEW_FIRST_EMAILS_MAX`), one per company per day across the
   workspace and `COMPANY_PER_CAMPAIGN_MAX` per campaign (`libs/application-generic/src/sending/cold-pick.ts`)
3. slots from now until 18:00 local, ≥ `COLD_GAP_MIN_MS` apart with a random extra, after the mailbox's last planned
   send of the day (`libs/application-generic/src/sending/cold-schedule.ts`); weekends plan nothing. A campaign may set
   its own `sendWindow` (days, from and until hour), which only narrows that: the DTO refuses anything outside
   Monday to Friday 08:00–18:00 and `safeWindow` clamps a stored one, so nothing is ever planned or due outside it

## Draft (`POST /campaigns/draft`, owners and admins)

"Tell us about your campaign": what the customer said (and the draft so far, when asking for a change) goes to Claude
on the writing model through the paid-call gate, rate limited per workspace, and comes back validated as a name,
the kind of business, where, who to email, the offer and a first email in our merge tags. The "about N
businesses" number is Hunter Discover's free count for the draft's filters, or null (the app then says nothing)
rather than a guess. With paid calls off the route answers `DRAFT_UNAVAILABLE` in plain words.

Each pick is reserved in this order, every write idempotent so a crashed plan is finished by the next one: the
outbound email (merged step, signature, opt-out line and `List-Unsubscribe` headers; a follow-up carries the
previous step's Message-ID as `In-Reply-To`), the `sends` row, the lead's `reservedStep`, then the `campaign.send`
job delayed until `dueAt`.

Starting a campaign needs its first email written and somewhere to send from: a chosen inbox, or with `all`, at
least one ready inbox in the workspace right now.

## Sending (`campaign.send`, sender role)

`CampaignSendService.process`: not early (a job that fires before `dueAt` is moved back to delayed), the campaign
still active, the lead still queued or active, the address not suppressed (checked again right here), then the
shared `SendService.process` (lease, claim, provider). After `sent`: the row keeps the Message-ID, the lead moves to
its next step with `nextDueAt` = `followUpDueAt` (same time of day; a weekend or evening moves to the next working
morning), and `mailbox_days.campaignSent` goes up by one. A paused campaign or `SENDING_DISABLED` releases the step
(row deleted, lead as before) so it is planned again later; a final failure or an ambiguous send finishes the lead
(`stopReason: send_failed`). The reclaimer in the plan tick settles `sends` rows nobody finished.

## Open tracking (`GET /t/o/:ticket.gif`, public)

Per campaign, off by default (a pixel is one more thing a filter can hold against a first email). When
`openTracking` is on, the builder adds an HTML part to every step (intro and follow-ups; the text part stays) ending
in a 1x1 `<img>` whose address is `TRACKING_BASE_URL` (or `API_URL/api/v1/t`) `/o/<ticket>.gif`. The ticket
(`libs/application-generic/src/campaigns/open-ticket.ts`) is signed with `LINK_SIGNING_SECRET` for the one purpose `open` and carries only
the `sends` row id, which is derived from the outbound key (`sendIdFor`) so a replanned step names the same row.

The route answers the same no-cache gif for every request, good ticket or not, so the address reveals nothing. It
is rate limited per IP (`OPEN_PIXEL_MAX_PER_WINDOW`); over the limit the gif is still answered and nothing is
counted. A valid ticket for a real send bumps `sends.openCount` and sets `sends.firstOpenAt`. The open's kind
(`libs/application-generic/src/campaigns/open-kind.ts`): fetched before the send was confirmed or within `OPEN_AUTO_WITHIN_MS` of `sentAt`
is `auto` (scanners, prefetching mail apps) and counts nowhere else; otherwise `person`, which also sets
`sends.openedAt` and the lead's `openedAt` / `openCount`. Only person opens reach the stats ("Opened it" = leads
with `openedAt`) and the "Opened it" contact state. Apple Mail Privacy Protection fetches later and looks like a
person, so some counted opens may be Apple's proxy; we accept that rather than guess from user agents.

## Stops

`inbound.received` reaches `CampaignStopsService` for every stored message with a campaign `outboundKey`: a reply
stops the lead (`replied`), a bounce stops it (`bounced`) and a `recipient_invalid` bounce also suppresses the
address; a reserved step is skipped so it never goes after the reply. An automatic reply does not stop the sequence:
it is known by its headers (Auto-Submitted, X-Autoreply…), its subject ("Out of office", "Automatic reply", and the
same in German, French, Spanish, Italian, Portuguese, Dutch and Nordic) or its opening words ("I am currently away").

Opting out is a reply, never a link to us (decided 9 Nov 2026): every email ends "Not for you? Just reply and let me
know, and I won't email you again." and carries `List-Unsubscribe: <mailto:sender?subject=unsubscribe>`, so a mail
app's own Unsubscribe button emails the sender. A reply that only asks to stop, after an optional "No thanks" or "Not
interested" and before an optional sign-off (`libs/application-generic/src/leads/opt-out-reply.ts`), or one with the subject "unsubscribe",
opts the lead out and suppresses the address. There is no unsubscribe link or page.

## Every email different

Mailbox providers spot the same email sent to many people, so:

1. Up to three wordings of each email (Versions below); each lead gets one.
2. Plain first email: under about 120 words, no images or attachments, at most one link, no tracking pixel unless the
   campaign turns open tracking on.
3. Same company: at most 1 new person per company per day, colleagues 3 to 5 days apart from different inboxes.
4. More volume means more inboxes and domains, never more per inbox.

Never send the same step to the same lead twice: the (campaign, lead, step) row is reserved first and marked sent
after; after 5 failed attempts that lead is skipped.

## Bounces and suppressions

A permanent bounce removes the lead from every campaign and adds the address to the do-not-email list; "mailbox
full" or a reputation block keeps the address. The do-not-email list is per workspace (addresses or whole domains),
checked when choosing leads and again right before sending. A campaign pauses itself when bounces pass 3% (8% hard
stop) or spam complaints pass 1.5% over 7 days (at least 50 sent). Inbox health after bounces is in `sending.md`.

## Not yet

AI opening lines and subject variants, the similarity check against the last 50 emails, re-checking an address older
than 90 days, lead timezones (the workspace's is used), and the "resume on date" actions for out-of-office replies.

## Versions

Each email can have up to three wordings, A, B and C (`EMAIL_VERSIONS_MAX`). A step's own subject and body are
version A; `versions` holds B and C. Picking a saved email copies all its versions into the campaign.

- A person is given one version when their first email is reserved (`lead.version`) and keeps it for every reminder,
  so a thread never mixes wordings. A reminder with fewer versions falls back to A. Each `sends` row records its
  `version`.
- New people are shared evenly (the version with the fewest people goes next) until every version has gone to
  `VERSION_TRIAL_PEOPLE` (50) people. After that, each new person gets the version with the best reply rate.
- The version is saved only where none is set, so a plan that crashed or ran twice never changes it
  (`libs/application-generic/src/sending/campaign-versions.service.ts`; the rule is `libs/application-generic/src/campaigns/email-versions.ts`).
- A saved email's page shows sent, opened and replied per email and version, across every campaign built from it.
  A reply counts for the person's version and the last email they were sent.

## Names

A campaign's name is unique in its workspace among campaigns not deleted, ignoring case and extra spaces
(`libs/application-generic/src/campaigns/campaign-name.ts`). The database holds it: `nameKey` with a unique index (`workspaceId`, `nameKey`), cleared when a
campaign is deleted so its name is free again (Postgres lets many rows hold no key).

- A new campaign (Leadoko chose its name in New campaign) that clashes is numbered quietly: "Dorset salons (2)".
- A rename the customer typed that clashes is refused: `409 CAMPAIGN_NAME_TAKEN`, "You already have a campaign
  called “…”. Choose another name."
