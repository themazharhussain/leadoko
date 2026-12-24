# Leads, Verification and Your Own Keys

How a short brief in plain words becomes checked people in a campaign. Code: `libs/application-generic/src/briefs/`,
`leads/`, `contacts/`. Sending rules are in [sending.md](sending.md).

Leadoko is free and has no plans or allowance. Each workspace brings its own provider keys and pays those providers
directly.

## Bring your own keys

Open the customer dashboard, **Settings, API keys**, and paste your keys:

| Key             | Get it from           | Needed for                                                                                                                                      |
| --------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Hunter          | hunter.io             | Finding companies (Discover) and the people at them (Domain Search, 1 Hunter credit per company)                                                |
| Anthropic       | console.anthropic.com | Turning a brief into searches, scoring companies, picking the right person, the campaign draft, "Write it for me", reply sorting, bounce causes |
| MillionVerifier | millionverifier.com   | Checking that every email address really exists before it is used                                                                               |

Every AI task uses Claude Haiku, the cheapest model, to keep each workspace's Anthropic bill low. `AI_MODEL_SMART`
and `AI_MODEL_FAST` in `.env.local` can point either group of tasks at a stronger model.

What works without each key:

- **No keys at all:** you can still connect inboxes, import your own contacts by CSV, write campaigns yourself, send
  and read replies.
- **No Hunter key:** lead finding does not run. **No MillionVerifier key:** found people are held unchecked and never
  emailed. **No Anthropic key:** writing help, drafts and reply labels are off with a plain message; finding keeps
  using what is already scored.
- A key is used only for its own workspace. Keys are stored encrypted, shown only as their last 4 characters, can be
  changed by owners and admins only, and are never logged or returned ([security.md](security.md)).

Your provider accounts hold your credits and limits. Leadoko calls them politely (rate limits below) and stops finding
when a provider says you are out of credits.

## The idea

- **Brief:** what you type once, for example _"B Corps in Canada with 20 to 200 staff and field teams. Reach the
  operations or people lead."_ It is saved as a standing order that runs every working day.
- **Slice:** one small search made from the brief (one industry, one region, one size band). A brief becomes 40 to 100
  slices so it never runs dry after the first page of results.
- **Waiting list:** companies already found and scored for a brief, waiting to be emailed.
- **Lead:** one person at one company with a checked email address, ready for a campaign.

You write the brief, pick a campaign and the inboxes, and read replies. Leadoko does the rest each working day.

## How it runs

When a brief is saved, the AI turns it into filters (industries, regions, sizes, keywords, countries, exclusions),
slices, and who to email (job titles, departments, seniority). You see the plan in plain words and can change it.

**Filling the waiting list** (background) runs whenever the list drops below three days of need. It takes the next
open slice, reads the next page of Hunter Discover results (never page 1 again), and for each company skips it if it was
already contacted, is already on a list, is on your do-not-contact list, or Hunter shows no personal emails (a free
check). The AI scores each company 0 to 100 against the brief with a one-line reason; below 60 it is never emailed. When
all slices are used the AI adds new ones. If nothing new appears for 3 days you are told to widen the brief.

**Every working morning at 08:00** in the workspace's time zone:

```
need today = new-email slots across the brief's ready inboxes (up to 5 new people per inbox), capped by the daily search cap (150)
while found < need and the waiting list is not empty:
   take the highest scored company
   Domain Search (a recent answer is reused for 90 days)
   the AI picks the best person for the target role (personal addresses first, generic info@ and sales@ last)
   MillionVerifier checks the address:  valid -> lead ready;  invalid -> next person;  risky (catch-all) -> only if allowed
   at most one new person per company per day
   add the lead to the campaign; the engine emails it today
```

Nothing is bought in advance: if inboxes are paused or the workspace is paused, no Hunter credits are spent. A daily cap
of 150 company searches stops a mistake from spending a month of credits in one morning; a search that finds nobody
does not count.

## Rules

1. Business to business only: registered organisations, never personal consumer addresses.
2. **No guessed addresses.** Every address comes from Hunter and is checked by MillionVerifier before sending.
3. Never pay twice: found companies and people are stored and reused for 90 days; a company Hunter has no emails for is
   remembered and never searched again.
4. Never email the same person from two workspaces within 90 days (the contact lock).
5. Do not contact is checked when a person is picked and again right before every send.
6. You can always see why a company was chosen (score and reason).

## When something is down

| Problem                              | What happens                                                               |
| ------------------------------------ | -------------------------------------------------------------------------- |
| Anthropic unavailable or no key      | Keep using already scored companies; no new scoring; finding is not paused |
| Hunter unavailable or out of credits | Stop new finding; follow-ups keep sending                                  |
| MillionVerifier unavailable          | Hold new leads unchecked and retry later; nothing unchecked is sent        |
| No inbox ready                       | Nothing is found and nothing is spent                                      |
| Brief running dry                    | The owner is warned days ahead with how many companies are left            |

## Provider rate limits

We stay at about half of each provider's own limit. Hunter Discover: 2 a second and 25 a minute. Hunter Domain Search: 5
a second and 250 a minute. MillionVerifier: 20 a second. Because the limits are per account, they are shared by every
engine process using the same key.
