# Warm-up and Sending Logic

How warm-up, campaign sending and replies work, written so any developer or AI can build it.
Follows the Warm-up System Plan and Outreach System Modules.
Numbers are planning targets and will be tuned with real data. Lead finding is in `outreach.md`.

---

## 1. Key ideas

- **Seed inboxes:** our own inboxes, together called our **warm-up network**. They only receive warm-up email
  and react to it.
- **Client inboxes:** the client's own sending inboxes. They send warm-up email to our seeds, then campaigns.
- **Warm-up:** each client inbox emails our seed inboxes every day; seeds open, rescue from spam and reply, so
  Google and Microsoft learn to trust the client inbox. **Client inboxes never warm each other**, so one bad
  client can't harm another.
- **85%+** always means 85% or more of an inbox's warm-up emails landed in the inbox, not in spam.

---

## 2. Our warm-up network (one-time setup, then grows)

1. Buy 3 domains on GoDaddy: 1 Google, 1 Microsoft, 1 other. 2 seed inboxes each = **6 seeds**.
   Domains are unrelated to example.com.
2. Set up SPF, DKIM and DMARC; switch off GoDaddy's parked page. Records must pass.
3. Domains age **14 days, no email sent**.
4. Seeds ramp on a paid warm-up tool for about 3 weeks.
5. When our engine is ready and **85%+** of seed emails land in the inbox: seeds move to our engine, our 4–5
   hand-warmed inboxes join, the paid tool is cancelled.
6. **Grow by provider:** when a provider's seeds average **over 40 warm-up emails sent or received a day**,
   buy a batch of 4–5 domains for that provider.

Until the network is large: a client inbox emails each seed **at most once a day**, so with 15 seeds a client
inbox sends at most 15 warm-up emails a day. The cap rises as seeds are added.

---

## 3. Client warm-up (per client)

```
client sets up 2–3 sending domains (never their main domain), 2–3 inboxes each
connect each inbox: Microsoft sign-in / Google app password / IMAP-SMTP
email authentication records pass?  no → client fixes records, check again
new domain      → wait 14 days (no email sent)
existing inbox  → 3-day placement test (10 warm-up emails a day to seeds, not braked):
                    85%+ in the inbox → start at day 14
                    70% to 85%        → start at day 7
                    under 70%         → start at day 0 in recovery mode for 7 days (extra rescue and replies from seeds)
set provider split: from the lead list (e.g. mostly Microsoft leads → more Microsoft seeds), or default
                    55% Microsoft, 35% Google, 10% other
each day: send warm-up emails to our seeds, a different seed each time
          start 3, +2 a day, up to 40
ready when: day 21 AND 85%+ in the inbox (7 days) AND not throttled, quarantined or blocked → sends campaigns
not ready (before day 21 or under 85%) → keep warming; a ready inbox that drops under goes back to warming
```
_Open for discussion:_ warming up from day 1 (instead of a silent 14-day wait) may build trust faster, since
activity is what builds reputation. The plan above keeps the 14-day wait.

### Daily warm-up volume

```
target = min(3 + 2 × daysWarming, 40)
if a warm-up email landed in spam in the last 48 h:  target × 0.75, ramp frozen 72 h
if recovery mode or health slowed:                   target × 0.5
once ready and sending campaigns: keep warm-up running alongside, each inbox its own 10 to 15 a day
never more than one email per seed per day
```

### When warm-up emails are sent

- Hours: 08:00–20:00 in the inbox's timezone; every day (can be limited to weekdays).
- Spread evenly over the remaining hours with random gaps (×0.55–1.45), at least 10 minutes after the inbox's
  last email of any kind, never exactly on the hour, quieter at lunch and before 09:00.
- Plain text, no links, no tracking. Content from a shared library of natural threads, written and reviewed by
  Claude in batches and kept topped up (`docs/warmup-patterns.md`, Conversation library).
- Each warm-up email carries a hidden header with a one-time token, so the seed can recognise it.

---

## 4. What a seed inbox does

The signals that protect reputation always or
nearly always happen, and the rest vary by email and by inbox, so the network never acts in lockstep.

| Step                   | Detail                                                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Find the email         | by the hidden token; fallback by Message-ID, or sender + subject within 2 days                                   |
| Record where it landed | inbox, tabs (count as inbox), or spam; by provider                                                               |
| Move out of spam       | **85%** of emails that landed in spam, straight away                                                             |
| File                   | **every** email, straight away (after the rescue, if there is one), into a warm-up folder; deleted after 30 days |
| Open / mark read       | **95%**, after a short random wait                                                                               |
| Mark important         | **30%**, after the same wait, just after the open                                                                |
| Star                   | **20%**, after the same wait, just after the open                                                                |
| Reply                  | **~30%**, 45 minutes to 5 hours later, same thread, conversations up to 6 messages                               |
- The wait before opening is between 45 seconds and an hour: most emails are opened within a few minutes, a few
  wait much longer, as real people check their mail. Marking important and starring follow the open by a few seconds.
- ~7% of emails are neglected: still rescued and filed, but never opened, marked important or starred.
- Each seed has its own fixed "personality", worked out from the inbox itself so it never changes: it rescues,
  opens, marks important, stars, neglects and waits a little more or less than average.
- Nothing is opened, marked important or starred between 22:30 and 07:30 in the seed's timezone; it waits until
  morning. Rescuing and filing happen straight away, whatever the time.
- For an inbox in recovery mode, seeds help more: rescue **95%**, mark important **60%**, reply ~60%.

### The folder a warm-up email is filed into

One folder name shared by every inbox would be a pattern the providers could learn, so there is none. The folder
follows the email's topic, in each inbox's own words, the way a busy person files the pitches that reach them:

- the topic comes from the conversation (§3): a recruiting pitch goes to a recruiting folder, a finance tool to a
  finance folder, a clinic pitch to a practice folder
- each inbox has its own wording for each topic, picked once and kept: one says `Recruiting`, another `Talent`,
  another `Agencies`
- British workplace words only, the names people really use to file inbound pitches: `Recruiting`, `Talent`,
  `Finance tools`, `Marketing`, `Clinic admin`, `Logistics`, `Legal tech`, `Bookings`, `New business`, `Leads`,
  `Review later`
- never "Warm-up", never "Leadoko", never one name across inboxes
- the customer can always see which folders hold warm-up mail, and the 30-day deletion works by token, whatever the
  folder

Until the conversation library exists, warm-up emails have no topic, so filing still uses one "Warm-up" folder; only
our own test inboxes are affected. This changes together with the library.

---

## 5. Health (nightly check)

Checked every night for every client and seed inbox: inbox rate, bounces, DNS records. Blocklists are not checked
(the lists that allow it charge commercial users); a bounce that names one is told to the client instead
(docs/connect.md, Blocklists).

| Pause and alert when                    | Measured over                               |
| --------------------------------------- | ------------------------------------------- |
| Inbox rate under **70%**                | last 7 days of warm-up                      |
| Bounces over **3%**                     | campaign emails                             |
| DNS records broken (SPF / DKIM / DMARC) | daily check; failing 72 h stops all sending |

Early slow-down before a pause: a single spam placement cuts warm-up by a quarter and freezes the
ramp for 3 days; an inbox rate between 70% and 85% halves campaign sending. Tell the client whenever an inbox
is slowed, paused or recovers.

---

## 6. Campaign sending

**Already built in an earlier app:** intro from one Gmail inbox, weekdays 8am–6pm, small batches. Leadoko extends it
to several inboxes per client:

```
only "ready" inboxes send (day 21 and 85%+, not throttled, quarantined or blocked, DNS records passing)
cold limit per inbox: 30 a day; 40 once ready and healthy for 3 months
daily limit = the lower of that (after the health brakes) and the inbox's own dailyLimit, if set
each morning, per inbox:
   1. all follow-ups due today (same inbox, same thread)
   2. then new first emails: at most limit ÷ (1 + follow-ups), so tomorrow's follow-ups still fit
   within the client's plan
send weekdays 08:00–18:00 (lead's timezone if known), spread through the day with random gaps
```

- Follow-ups in the same thread on **day 3, 5 and 7** after the intro (`FOLLOW_UP_OFFSET_DAYS`, decided 3 Nov 2026).
- Numbers and rules: `docs/warmup-patterns.md`, Readiness and cold sending.
- Leads are re-checked before sending if their check is **older than 90 days**.
- Never send the same step to the same lead twice: reserve the (campaign, lead, step) row first, mark it sent
  after; after 5 failed attempts, skip that lead.

### Every email different

Mailbox providers spot the same email sent to many people. So:
1. **AI writes 1–2 personal opening lines for every lead** (their company, role, why they were chosen).
2. **3–5 versions** of each subject, opening and ask; each lead gets a random mix.
3. Before sending, compare with the inbox's last 50 emails; if over ~80% the same, rewrite.
4. **First email quiet:** plain text, under ~120 words, no images or attachments, at most one link, no tracking
   pixel.
5. **Same company:** at most **1 new person per company per day**, at most 2–3 per campaign, colleagues
   **3–5 days apart** from different inboxes and versions.
6. More volume = more inboxes and domains, never more per inbox.

---

## 7. Replies (checked every 15 minutes)

Matched to our email by `In-Reply-To`; fallback the sender is a lead. Sorted cheapest first: headers/subject
(`Auto-Submitted`, "Out of office", "Automatic reply"…), then keywords ("unsubscribe", "not interested",
"let's chat"…), then AI only if still unclear.

| Reply                                 | What happens                                                                                                   |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Replied** (a person)                | AI stops; **a person takes over** → call booked, then signed                                                   |
| **No thanks** or **bounce**           | **never emailed again** (do-not-email list for the whole organisation)                                         |
| **Out of office**                     | wait until they're back (date read from the email, else 7 days), then **resend the intro; follow-ups restart** |
| **No reply after the last follow-up** | AI finished for that lead                                                                                      |
| Automatic (ticket, no-reply)          | ignored                                                                                                        |

_Leadoko addition:_ when anyone at a company replies, stop emails to their colleagues too.

---

## 8. Bounces, unsubscribes and protection

- **Bounce:** permanent failures only; remove the lead from every campaign and the do-not-email list.
  "Mailbox full" or a reputation block keeps the address.
- **Unsubscribe** link in every campaign email plus `List-Unsubscribe` and
  `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers.
- **Do-not-email list** per organisation (addresses or whole domains), checked when choosing leads and again
  right before sending. Leads already partners are skipped and never added twice.
- **Auto-pause a campaign:** bounces over 3% (or 8% hard stop) or spam complaints over 1.5% across 7 days
  (min 50 sent).

---

## 9. Open and click tracking

Not on first emails (see section 6). On later emails, and only when the campaign's open tracking is switched on
(off by default, per campaign): 1-pixel open image and redirected links on the client's tracking domain. Ignore machine activity: security scanners, Apple Mail Privacy Protection, opens within 60 s of
sending, clicks within 30 s, several links clicked within 5 s. Warm-up email is never tracked.

---

## 10. Connecting inboxes

| Method                            | Checks before saving                                                                            |
| --------------------------------- | ----------------------------------------------------------------------------------------------- |
| Sign in with Microsoft            | every permission granted, long-lived token, real address read, not already connected            |
| Google app password / IMAP-SMTP   | live login test to IMAP and SMTP (no email sent); server settings filled in for known providers |
| Google or Microsoft whole company | customer's admin approves Leadoko once; mailboxes picked from the staff list                    |
| Spreadsheet / vendor import       | each row tested like above, 8 at a time, max 3 per provider                                     |
- Login errors in plain words: wrong password, can't reach server, certificate problem, port blocked.
- New mail read every few minutes; a revoked token marks the inbox "reconnect needed".

---

## 11. Rollout timeline

| When         | What                                                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Days 1–2     | Buy seed domains, set up records, register the Microsoft app                                                                   |
| Days 2–7     | Engine core: Gmail/Microsoft/IMAP send, find, move, reply; database and scheduler; conversation library                        |
| Days 6–12    | Warm-up loop: ramp, seed rotation, capacity rules, nightly health checks, auto pause                                           |
| Days 10–17   | Connect screens, DNS checker, placement test, provider mix, dashboard, alerts; end-to-end tests on our 4–5 hand-warmed inboxes |
| Week 2.5–3.5 | Seeds start their ramp on the paid tool; our engine runs alongside; first clients onboarded                                    |
| Weeks 4–5    | Seeds reach 85%+ and move to our engine; first clients move over; paid tool cancelled                                          |

Two things can't be sped up: new domains wait 14 days, and every new inbox needs about 3 weeks of ramp.
