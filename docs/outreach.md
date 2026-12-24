# Lead Finding and Outreach Logic

How a customer describes who they want to reach once, and Leadoko finds the right companies and people every
day and hands them to the sending engine. Written so any developer or AI can build it.
Sending rules are in `sending.md`, campaigns in `campaigns.md`, replies in `replies.md`.

---

Follows the Outreach System Modules (leads and verification): prompt in plain words → Claude turns it into
Hunter filters → Hunter finds organisations → Claude ranks the best fits → Hunter finds the people → already a
partner? skip → verify → queued for sending. This doc adds how that runs every day without running dry or
overspending.

## 1. Key ideas

- **Brief:** what the customer types once, in plain words. Example: _"B Corps in Canada with 20–200 staff and field
  teams. Reach the operations or people lead."_ Saved as a standing order that runs every working day.
- **Slice:** one small, specific search made from the brief (one industry × one region × one size band).
  A brief becomes many slices so it never runs out after the first page of results.
- **Waiting list:** companies already found and scored for a brief, waiting to be emailed. Finding is free;
  only companies taken from the waiting list cost money.
- **Lead:** one person at one company with a checked email address, ready for a campaign.

---

## 2. The customer's view

1. Write the brief, choose the campaign (email + follow-ups) and the mailboxes to send from.
2. New leads are emailed each morning (**automatic**). **Review first** (the customer ticks leads before they are
   emailed) is switched off, decided 3 Nov 2026: the app has no tick list yet, so a brief always runs
   automatically whatever its stored mode (`libs/application-generic/src/briefs/limits.ts` `REVIEW_FIRST_ON`). The schema keeps the mode
   fields for when it comes back.
3. Leadoko does the rest every working day. The customer only reads replies.
4. An evening summary: how many companies found, emailed, replied.

The customer never writes the same brief twice and never presses "run".

---

## 3. Data sources

| Source               | Gives                                                                                   | Cost                             |
| -------------------- | --------------------------------------------------------------------------------------- | -------------------------------- |
| Hunter Discover      | companies matching filters: name, website, how many emails Hunter holds                 | free                             |
| AI (Claude)          | turns the brief into searches, scores companies, picks the best person, picks the intro | small                            |
| Hunter Domain Search | up to 10 real people at a company with job titles and emails                            | **1 credit per company (~2.3¢)** |
| MillionVerifier      | checks an email address really exists                                                   | ~0.2–0.37¢ per check             |

**Hunter Discover is the only company source** (decided 3 Nov 2026: no Companies House). Every slice is one Discover
search; Discover's own filters (industry, country and city, headcount, keywords, company type) are the whole plan.

**No guessed email addresses.** Every email comes from Hunter and is checked by MillionVerifier
(The original diagram says "Hunter verifies"; we use MillionVerifier because it is cheaper; same step, same rule:
valid → queue, else try the next person, else list the company unticked).
Hunter's terms require written approval before reselling its data inside Leadoko; get it before launch.

---

## 4. When a brief is saved (once)

```
brief → AI → search plan:
   filters    = industries, regions, company sizes, keywords, countries, exclusions
   slices     = 40–100 combinations of those filters (e.g. "B Corp + cleaning + North West + 20–50 staff")
   who to email = target job titles / departments / seniority (e.g. operations, founder, HR; senior)
save brief + plan; status = on
```
The customer sees the plan in plain words and can edit it ("also include Scotland", "not charities").

---

## 5. Filling the waiting list (background, free)

Runs whenever a brief's waiting list drops below **3 × its daily need**.

```
take the next open slice
read the NEXT page of results for that slice (never page 1 again; bookmark saved per slice)
for each company:
   skip if: already contacted by this customer ever, already on any waiting list for this customer,
            on the customer's do-not-email list, company dissolved,
            Hunter shows 0 personal emails (free check, no credit)
   AI scores it 0–100 against the brief (once, when added), with a one-line reason
   add to waiting list
slice used up → mark it done, move to the next slice
all slices done → AI adds new slices (nearby regions, related industries, wider sizes)
nothing new for 3 days in a row → tell the customer: "About N companies left. Widen your brief?"
```

Discover gives 100 companies a page and stops at offset 10,000, so a slice is done at the latest there; the free
`emails_count` on each row is what "0 personal emails" is read from. A company added while the AI is unavailable
waits with a default score and is marked unscored (§10).

---

## 6. Every working morning (08:00 customer's time)

```
need today = new-email slots across the brief's READY inboxes
             (ready = connected and verified; 5 new first emails per ready inbox per day, see sending.md)
need today = min(need today, emails left in the customer's monthly allowance, today's search cap)

while found < need today and waiting list not empty:
   take the highest-scored company
   count 1 search against today's search cap
   Domain Search (cached? reuse : call Hunter, 1 credit)
   nobody found → the search does not count, next company
   AI picks the best person for the brief's target role
   MillionVerifier checks the address
      valid → lead ready
      risky (catch-all) → only if the customer allows risky; else try the next person at that company
      invalid → try the next person; none left → next company (the search counts)
   skip if this company already got a new person today (max 1 per company per day, 2–3 per campaign)
   AI picks which intro email suits this company (if the campaign has several)
   AI writes 1–2 personal opening lines for this lead
   add the lead to the campaign → the sending engine emails it today (follow-ups first, then new)
```

- Review-first mode (leads wait for the customer's tick instead of being added straight away) is off since
  3 Nov 2026; see §2.
- Nothing is bought in advance: if mailboxes are paused, the plan is cancelled or the month's emails are used up,
  no Hunter credits are spent.

---

## 7. Never pay twice

- **Every company and person found is stored**, shared across all customers. A Domain Search for a company
  already searched in the last 90 days costs nothing.
- **Never email the same person from two Leadoko customers** in the same 90 days (protects reputation and
  the person's inbox).
- A company Hunter has no emails for is remembered, so it's never searched again.
- One credit returns up to 10 people, so search once per company, never per person.

---

## 8. Customer limits and money

A new workspace starts on a free trial: 100 emails or 14 days, whichever runs out first. Then it needs a plan: emails a
month, as on the pricing page (1,000, 2,500, 5,000, 10,000 or 25,000), counted from the day it paid (docs/billing.md).

- **Every campaign email counts**: the first email and each follow-up, one each.
- An email is taken from the month when it is planned, before anything is written. It is given back if it never
  goes (campaign paused, the person replied or opted out, the send failed before reaching the provider). One that
  may have reached the provider still counts.
- Allowance resets each billing month; no rollover. Add-on packs (e.g. +500 emails).
- Limit reached → all campaign sending stops until next month, follow-ups included, and briefs pause ("Monthly
  limit reached"), so no Hunter credits are spent on people we can't email.
- Finding people never uses the month's emails. A daily search cap per customer (150 company searches) stops a
  mistake spending a month of Hunter credits in one morning; a search that finds nobody does not count.
- **Our side:** alert when Hunter, MillionVerifier or AI balances drop below 20%; one switch to stop all paid
  calls instantly.

Cost per company ≈ 2.3¢ Hunter + ~0.4¢ checks + ~0.5¢ AI ≈ **3–4¢**.

---

## 9. Choosing the person

From the up to 10 people Hunter returns for a company:
1. Keep personal addresses (name@), drop generic ones (info@, sales@) unless nothing else exists.
2. Prefer the brief's target department and seniority; AI breaks ties using job titles.
3. Prefer addresses Hunter marks as more confident / recently seen.
4. Store the others as backups if the first fails checking.

---

## 10. When things go wrong

| Problem                                             | What happens                                                                                                                       |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| AI unavailable (e.g. spending limit hit)            | keep taking from the already-scored waiting list; skip new scoring; alert us. **Never pause the brief as "running dry" for this.** |
| Hunter unavailable / out of credits                 | stop new finding, keep sending follow-ups, alert us                                                                                |
| MillionVerifier unavailable                         | hold new leads unchecked (don't send), retry later                                                                                 |
| No inboxes ready (before day 21 or under 85% inbox) | don't find anything; nothing is spent                                                                                              |
| Brief genuinely running dry                         | warn the customer days ahead with how many are left                                                                                |

---

## 11. Records to keep

- **Brief:** text, plan (filters, slices, target roles), status, paused reason, daily need, last run.
- **Slice:** filters, bookmark (page/offset), status (open / done), companies found.
- **Waiting list entry:** company, website, score, reason, source, status (waiting / taken / skipped).
- **Company (shared):** name, website, industry, size, Hunter's free email counts, last searched, people found,
  "no emails" (never searched again).
- **Person (shared):** name, title, department, email, Hunter confidence, check result, checked at.
- **Usage ledger:** every paid call (Hunter, MillionVerifier, AI) with customer, brief, cost and result. Cached
  answers are written too, marked cached, so "why was nothing paid?" is answerable.
- **Pick:** one person chosen for one customer, with the score and reason that chose the company; handed to the
  campaign as a `leads.add` job at once (it would wait for the tick in review-first mode, which is off, §2).
- **Run log per morning:** needed, taken, credits used, checks, skipped and why. Answers "why did we only find 3
  today?" without reading server logs.

---

## 12. Rules

1. Only B2B: registered businesses and organisations, never sole traders or personal consumer addresses.
2. Every email says a reply opts out, and a reply asking to stop does; the do-not-email list is checked before every send.
3. No guessed addresses; every address checked before sending.
4. Only pay for companies on the day they are emailed.
5. Store what we find; never search or check the same thing twice within the refresh period.
6. The customer can always see why a company was chosen (score + reason).
