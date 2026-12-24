# Warm-up Patterns

**One idea:** every mailbox behaves like a different person. Mailboxes get flagged when many of them act the same
(same ramp, same hours, same text), so each piece below removes one kind of sameness.

Every piece is **separate and switchable**: when Google or Microsoft change their rules, turn the affected piece off
with its setting, then change or delete it. Nothing else depends on it. The rules themselves are in `warmup.md`.

Status: ✅ built and running · 🟡 built, waiting on content. Every piece always runs; the only setting is the library
top-up (`WARMUP_LIBRARY_TOP_UP`, off unless set to `true`, as it spends money). In an emergency, `SENDING_DISABLED=true`
stops all sending.

## The pieces

| Piece                   | What it does                                                                                             | Why                                              |
| ----------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| ✅ Seed actions         | Seeds rescue from spam, file, read, mark important, star                                                 | Providers learn trust from how people treat mail |
| ✅ Varied timing        | Each action waits 45 s to 1 h, quiet 22:30 to 07:30, some mail left unopened                             | Instant reactions look automated                 |
| ✅ Person profile       | Each mailbox gets its own hours, days off, reply speed, holidays, set once                               | One shared rhythm is a pattern                   |
| ✅ Own ramp             | Each mailbox has its own start, speed and ceiling                                                        | A shared "3, +2 a day" staircase is easy to spot |
| ✅ Scheduler            | Send times come from the profile; bank holidays; some weekends                                           | Same send hours across mailboxes                 |
| ✅ Health brakes        | Spam rate, bounces and DNS per mailbox; slow down or pause (Health)                                      | Stop before a mailbox is harmed                  |
| ✅ Spread deletion      | Warm-up mail is binned at a random day 20 to 30, in small batches                                        | Bulk deletion on one day is a pattern            |
| 🟡 Conversation library | Threads between loose work acquaintances, topped up by Claude when `WARMUP_LIBRARY_TOP_UP` is on (below) | Repeated text is the easiest pattern             |
| ✅ Thread replies       | Seeds answer 30%, 45 min to 5 h later, with the thread's next message                                    | One-way mail looks like a campaign               |
| ✅ Topic folders        | Filed into a folder named by topic, worded per mailbox (Finance, Accounts…)                              | One shared "Warm-up" folder is a pattern         |
| ✅ Pairing rules        | New talks to old, pair ≤ 2 a week, provider split, healthy seeds, daily caps                             | The same pairs always talking is a pattern       |
| ✅ Nightly self-check   | Looks for send-time spikes, ramp clusters, repeated text; slows down and alerts                          | Catches patterns we did not plan for             |

## Conversation library

One bank shared by every workspace; no customer data.

- **What a thread is (decided 12 Nov 2026):** a soft business pitch from one unnamed company to another, in the same
  shape a mailbox will later send for real, so its warm-up history matches its campaign mail. The opener is a polite
  pitch (greeting, a specific observation about the recipient, what the tool does, often a short bullet block, a soft
  question, a varied sign-off word); the recipient replies like a real busy person (interested, a question, or a
  polite pass). 2 to 6 messages, short replies allowed, the last one closes without a question. No names, companies,
  links, prices, dates or signatures: the sender's name is added when sent (`docs/signature.md`). Fits any pair of
  mailboxes.
- **Variety:** each thread draws its own scenario (48, across recruiting, finance, marketing, healthcare, logistics,
  legal, hospitality and general), tone (6), opening line (6), length (4) and reply count (`library/themes.ts`).
- **Made in two Claude batches** (Sonnet, batch API at half price; `library/library-top-up.service.ts`):
  1. write: Claude writes the thread with 5 subject lines, best first (`library/write-prompt.ts`). The first subject no
     library thread has is used (`library/pick-thread.ts`): with one subject, nearly every thread clashed with one
     already taken once the library held a few hundred (2 Dec 2026). A reply past the number asked for is dropped;
  2. our checks (`library/check-conversation.ts`): British spelling, spam words, no "warm-up"/"test" wording, at most
     one "!" a message, no self-signing, no near-duplicates, and no two threads with the same subject or opening;
  3. review: a second call scores pitch, template feel, naturalness and confidence (`library/review.ts`). Kept only
     if natural with confidence 0.70+, pitch under 0.60 and template under 0.80. Unclear means rejected.
  4. every batch stores why threads were not kept (`reasons`, most common first), from our checks or the review.
- **Top-up:** the engine checks every 15 minutes and starts a write batch at most every 6 hours, to keep the bank at
  30 days of the busiest inbox's sends (at least 200, at most 5,000), at most 250 a run and 1,000 a day. By hand:
  `pnpm --filter @leadoko/api script warmup-library-top-up --count 20`.
- **Picking:** a thread neither the sender nor the seed saw in 30 days, least used first. If all were seen, the one
  seen longest ago (a soft rule, so warm-up never stops). Never the same thread twice in one sender's day.
- **Retiring:** a thread with 20+ sends, 3+ spam landings and a 15%+ spam rate over 14 days stops being used.
- **Inbound cap:** a client inbox receives at most twice what it sends a day (10 to 60); a seed up to its own number
  between 50 and 60. A reply or conversation that would go over is not sent.

## Daily caps and delivery

- **Two-way:** seeds also start 20% to 40% of a client inbox's conversations each day (its own share), each in the
  seed's own hours and never a seed the inbox writes to that day. A seed starts at most its own 20 to 30 a day
  (`plan/incoming-planner.service.ts`). The pair limit (twice a week) counts both directions.
- **Replies count towards the day:** a client inbox's replies share its daily target (23 new + 17 replies = 40). The
  morning plan keeps the inbox's incoming share of the target free for answering (to what seeds start and to seeds'
  replies in its own threads), or more when more answers are already booked, and starts the rest itself
  (`ownStartsFor`). A reply that would go over the target is not sent. A seed sends at most its own 40 to
  55 a day, replies and new conversations together (`plan/caps.ts`).
- **Healthy seeds only:** a seed whose own mail reached the inbox or a tab less than 85% of the time over 7 days is
  not used. A seed with too little mail to judge is.
- **Not delivered:** a sent warm-up email the receiving inbox has not seen 90 minutes later is marked `missing`, which
  counts against the sender's inbox rate (brakes). If it turns up later, it is recorded where it landed. One that
  bounced is never marked `missing`: its bounce already counts against the sender. (`plan/delivery-check.service.ts`).
- **Real test:** `pnpm --filter @leadoko/api script warmup-start --clients a@x.com --seeds b@y.com` starts warm-up on connected test
  mailboxes until the app has its own warm-up start.

## Health

Checked for every client inbox each morning when its warm-up day is planned (`plan/brakes.ts`, a pure rule;
`libs/application-generic/src/health/` stores the verdict and tells the customer): five bands, from healthy to blocked.
It replaces `warmup.md` §5's "pause under 70% inbox rate" and "bounces over 3%" on
purpose: where mail lands is a reading of reputation, not misconduct, and warm-up is how reputation recovers, so
placement only ever slows a mailbox down; bounces are what take it out of the pool. Numbers in
`shared/pattern-limits.ts` (`BRAKE_*`, `COLD_*`).

| Signal                            | Window, floor        | Band          | Warm-up                                | Cold sending (later) | Seeds                           |
| --------------------------------- | -------------------- | ------------- | -------------------------------------- | -------------------- | ------------------------------- |
| Spam share of delivered mail 10%+ | 7 days, 20 delivered | `watch`       | unchanged                              | 70%                  | recovery: rescue 95%, reply 60% |
| Spam share 20%+                   | 7 days, 20 delivered | `throttled`   | half volume, gaps doubled, ramp frozen | 50%                  | recovery                        |
| Bounces 5%+ of what was sent      | 30 days, 100 sent    | `quarantined` | paused 7 days                          | none                 |                                 |
| Bounces 10%+                      | 30 days, 100 sent    | `blocked`     | paused 30 days                         | none                 |                                 |
| SPF or DMARC failing              | 72 hours             | (kept)        | paused until the records pass          | none                 |                                 |
- **Hysteresis:** throttled lifts to watch under 15% spam, watch lifts under 7.5%, so a mailbox near a line does not
  flap. A hold (quarantine, block) runs its full term even if the numbers improve, then 72 hours at half volume
  before the mailbox is trusted again. Never a pause from placement alone, however bad.
- **Rates:** the spam rate is of delivered mail (inbox, tab, spam; tabs count as inbox). Mail that never arrived
  (`missing`) counts against the 7-day inbox rate the dashboard shows and readiness uses (85%+ once there is enough mail to judge), not
  against a provider's verdict. No rate under 20 deliveries.
- **By provider:** every landing is also counted in `mailbox_days` under the provider that received it (google,
  microsoft, yahoo, other), and the inbox rate per provider over 7 days is on the mailbox (`inboxRate7dByProvider`,
  `scoreByProvider` in the API), since an inbox can be trusted by Gmail and distrusted by Outlook.
- **Gone:** one spam landing no longer cuts the day by a quarter or freezes the ramp for 72 hours (warmup.md §3). At
  20+ emails a day a single landing is noise, and the rate bands above do that job. Recovery mode no longer halves
  the target on its own either: the bands decide the volume, recovery only changes what seeds do.
- **Stored for campaigns:** `mailboxes.health` holds the band, `coldFactor` (1, 0.7, 0.5 or 0), the rates, and when
  a hold or rest ends. Campaign sending reads it when built; nothing else needs to.
- **Alerts:** every change of standing (band or warm-up state) is one `health_events` row (`slowed`, `paused`,
  `recovered`, with the reason) and one plain email to each workspace owner, start and end alike. The change is
  claimed with a conditional update on the stored key, so a job running twice records and emails once. A first
  verdict of healthy is not news. No in-app or push alerts.
- **Blocklists:** not checked (the useful lists charge commercial users). A bounce whose report names a blocklist or
  the sender's reputation is stored as `reputation_block` and counts like any bounce; when the last 30 days hold one,
  the alert email tells the owner to check the domain at MXToolbox and Spamhaus by hand (docs/connect.md,
  Blocklists). In short: no list lookups, bounce causes, spam-rate slow-down, bounce quarantine.

## Placement test

An inbox already in use when it is connected does not wait 14 days; it runs a 3-day placement test first
(`warmup.md` §3; `plan/placement-test.ts`, a pure rule; `POST /mailboxes/{id}/placement-test` starts it on a
`connected` inbox, owner or admin, status `testing`). The inbox sends a short burst to seeds over a few days, and the share
that reached the inbox decides where warm-up starts.

- **What it sends:** 10 ordinary warm-up emails a day for 3 days (`PLACEMENT_TEST_*`), planned by the daily planner
  like any warm-up day, to seeds picked by the usual pairing. Seeds react as they always do. The whole burst goes
  out: no share is kept back for replies and seeds do not start conversations with the inbox during the test.
- **Not braked:** the brakes would halve a damaged inbox's burst and hide the answer, so the test runs at full
  volume with no health verdict. 30 sends clears the 20 needed to judge a rate.
- **Verdict:** on the plan after the third day (so the last day's mail has had the night to land), the inbox rate of
  everything the test sent (tabs count as inbox, mail that never arrived counts against): **85%+** skips warm-up to
  **day 14**, **70% to 85%** to **day 7**, **under 70%** starts at **day 0 in recovery mode** for 7 days
  (`warmup.recoveryUntil`: seeds rescue 95%, mark important 60% and reply 60%, whatever the bands then say). Too
  little mail to judge starts at day 0 in normal mode. The verdict and rate are kept on `warmup.test`, and the first
  warm-up day is planned the same morning.

## Provider split

The share of a day's seeds at Google, Microsoft and other providers (warmup.md §3 "set provider mix"), so an inbox
earns trust where its leads read their mail. One split per workspace (`workspaces.providerSplit`, absent means the
default), read by both the inbox's own starts and the seeds' starts (`plan/provider-split.ts`, `pairMixFor`).

- **Default:** 55% Microsoft, 35% Google, 10% other (`PAIR_DEFAULT_MIX`): business email is mostly Microsoft 365.
- **From the leads:** once leads exist, each lead's provider is read from its domain's MX records
  (`libs/application-generic/src/mailboxes/mail-provider.ts`, a pure classifier: google, microsoft, zoho, yahoo, other;
  `domains/mail-provider-lookup.service.ts` looks them up with the same hardened resolver as the record check and
  remembers each domain in Valkey for 7 days). `suggestProviderSplit` turns a list of providers into whole-percent
  shares, Zoho and Yahoo counted as other, and stands by the default under 50 known providers (`SPLIT_MIN_SAMPLE`).
- **By hand:** `PUT /workspaces/current/provider-split` (owner or admin) stores three shares that add up to 1;
  `GET /workspaces/current` shows them.

## Readiness and cold sending

When an inbox may send campaign email and how much (warmup.md §3 and §6). Readiness is decided after each day's plan
(`plan/readiness.ts`); the cold numbers live in `libs/application-generic/src/sending/limits.ts` and the rules in `libs/application-generic/src/sending/cold-limits.ts`
(`ColdLimitsService` answers them for one mailbox), ready for the campaign module. Nothing sends cold email yet.

| Rule                | Value                                                                                                                                                                                                                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ready               | from the first warm-up day (decided 5 Nov 2026, no fixed wait): the domain's MX, SPF and DMARC pass (a shared address like gmail.com always does), the 7-day inbox rate is 85%+ or too early to judge, and the band is `healthy` or `watch`. An inbox already in use runs its 3-day placement test first                              |
| Back to warming     | its records fail, the rate drops under 85%, or the band turns `throttled`, `quarantined` or `blocked`; it is ready again the day it recovers, and its cold ramp starts over                                                                                                                                                           |
| May send cold       | `canSendCold`: status `ready`, band not `quarantined` or `blocked`, and the DNS gate open (`dnsGateClosed`, shared with warm-up)                                                                                                                                                                                                      |
| Cold limit          | **5** on the first ready day, **+5** each day after (`COLD_RAMP_START`, `COLD_RAMP_STEP`, from `warmup.readyAt`), up to **30** a day; **40** once mature: ready for **3 months** with no `throttled`, `quarantined` or `blocked` health event since (`COLD_DAILY_LIMIT*`, `COLD_MATURE_DAYS`; `warmup.readyAt`, `health_events.band`) |
| Daily send limit    | the lower of the cold ramp after the brakes (`coldLimit × coldFactor`, rounded down) and the mailbox's own `dailyLimit` when one is set (`dailySendLimit`)                                                                                                                                                                            |
| New contacts a day  | `limit ÷ (1 + follow-ups)`, rounded down, so each day's intros leave room for their follow-ups later; under one whole sequence a day nothing new starts (`newContactsPerDay`); and never more than 5 (`COLD_NEW_FIRST_EMAILS_MAX`, warmup.md §6)                                                                                      |
| Follow-ups          | days **3, 5 and 7** after the intro (`FOLLOW_UP_OFFSET_DAYS`), the one schedule, as warmup.md §6                                                                                                                                                                                                                                      |
| Warm-up while ready | each ready inbox keeps warming at its own number between **10 and 15** a day (`RAMP_WITH_CAMPAIGNS`)                                                                                                                                                                                                                                  |
| Open tracking       | per campaign, **off** by default (`CAMPAIGN_OPEN_TRACKING_DEFAULT`); opens within 60 s, clicks within 30 s and several clicks within 5 s are labelled `auto`, never a person (`OPEN_KINDS`)                                                                                                                                           |

## Left out on purpose

Never build these, whatever the gain: automatic newsletter or tool sign-ups in a customer's name; spreading over many
OAuth apps to dodge enforcement; fake business events under real people's names; promising "never caught".

## Policy watch

Re-read these every 3 months, and whenever deliverability drops. Each row names the pieces it can affect.

| Page                                                                                                                                                 | Check for                               | Affects                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------- |
| [Google: email sender guidelines](https://support.google.com/a/answer/81126)                                                                         | volume, spam-rate, authentication rules | ramp, brakes                          |
| [Gmail program policies](https://www.google.com/gmail/about/policy/)                                                                                 | what counts as abuse or automation      | seed actions, replies, the whole flow |
| [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy)                                            | what we may do with mailbox access      | seed actions, deletion, folders       |
| [Google OAuth verification FAQ](https://support.google.com/cloud/answer/9110914)                                                                     | review needed for Gmail scopes          | connecting Google mailboxes           |
| [Outlook.com postmaster](https://sendersupport.olc.protection.outlook.com/pm/)                                                                       | Microsoft sender requirements           | ramp, brakes                          |
| [Exchange Online limits](https://learn.microsoft.com/en-us/office365/servicedescriptions/exchange-online-service-description/exchange-online-limits) | sending and recipient limits            | ramp, scheduler                       |
| [Microsoft publisher verification](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview)                        | app trust for organisations             | connecting Microsoft mailboxes        |

## When a policy changes

1. Find the affected rows above and switch those pieces off in the settings. No code change, no deploy of logic.
2. Decide: adjust the piece, or delete it. Each piece lives in its own folder under `libs/application-generic/src/warmup/`.
3. Update this file and `warmup.md` in the same change, and note the date and the policy that changed.
