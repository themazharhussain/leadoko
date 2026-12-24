# Billing

How a workspace pays for Leadoko. Code: `libs/application-generic/src/billing/`, the allowance in `libs/application-generic/src/allowance/`, the app's
Settings > Your plan and Invoices.

## The rules

- **Free trial:** every new workspace gets 14 days or 100 campaign emails, whichever runs out first
  (`libs/application-generic/src/billing/trial.ts`). No card. Each workspace keeps the trial it started with.
- **Plans** are monthly Stripe prices whose lookup key starts with `lo_emails_` and whose metadata has
  `emails_per_month`. An admin changes a price in Stripe; the app reads it within 5 minutes (`plans.service.ts`).
  Existing customers keep what they bought until they change plan.
- **Every campaign email counts**, the first and each follow-up. Warm-up emails never do.
- **The month runs from the day they paid** (their billing date), not the 1st. Unused emails do not carry over.
- **Sending is allowed** during the trial, and while the subscription is `active` or `past_due` (Stripe is
  retrying the card). It stops when the trial ends, and when the subscription is `unpaid`, `canceled`,
  `incomplete` or `paused` (`billing-rules.ts`).
- **Bigger plan:** charged now for the rest of the month; the extra emails are added to this month at once.
  **Smaller plan:** waits for the next billing date (a Stripe subscription schedule). This month stays on the plan paid
  for, with its emails; no charge, no credit. "Keep my plan", or choosing the current plan, drops the waiting change for
  free; a bigger plan drops it and starts now. The same as Claude, ChatGPT and most SaaS.
- **Cancel:** at the end of the month already paid for. Sending carries on until then.
- **A payment fails** (renewal): "payment due", one email to the owners, sending carries on while Stripe retries; after
  the last retry, sending stops. **Pay now** on Your plan charges the unpaid invoice at once (`POST /billing/pay`).
- **A bigger plan's card is declined or needs the bank's check:** the plan stays as it was (`pending_if_incomplete`);
  the app shows Stripe's decline reason at once, or opens the bank's check (3D Secure) and carries on when it passes.
- **VAT:** Leadoko is not VAT registered yet (UK threshold £90,000 of sales in 12 months), so prices are the whole
  price and Stripe Tax, with no UK registration, adds £0. On the day it registers: add the UK with the VAT number in
  Stripe (Tax, Locations) and set `VAT_REGISTERED = true` in the frontend's `constants/pricing.ts`; prices then say
  "plus VAT" and Stripe adds it. Invoices, the invoice email and the payment reminder show VAT only when Stripe charged
  some. Payment is by card only.

## What talks to what

```
Settings > Your plan ──► POST /billing/checkout ──► Stripe Checkout Session (ui_mode: elements)
       our payment form, Stripe's card box inside ──► Stripe takes the payment
Stripe ──► POST /api/v1/webhooks/stripe ──► signature checked, event stored by id, billing.event queued
engine (worker role) ──► reads the event and the subscription back from Stripe ──► billing_accounts
the app reads GET /billing every 2 s until the change shows (up to 30 s)
```

Our records change **only** from webhooks. The app's routes ask Stripe and return; they never write a plan, a
status, a billing date or a card themselves. So Stripe and Leadoko cannot disagree, and a lost request cannot
leave half a change behind.

## Webhooks

Endpoint: `https://api.example.com/api/v1/webhooks/stripe` (local: an ngrok address to port 3001, or
`stripe listen --forward-to localhost:3001/api/v1/webhooks/stripe`). Signing secret: `STRIPE_WEBHOOK_SECRET`.

| Event                                                                               | What it does                                                                                                                                                                                                                             |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `checkout.session.completed`                                                        | subscription mode: stores the new subscription. Setup mode: makes the new card the default for the customer and the subscription                                                                                                         |
| `customer.subscription.created`, `.updated`, `.deleted`                             | stores plan, status, billing dates, cancellation and card; a bigger plan in the same month adds its extra emails once                                                                                                                    |
| `subscription_schedule.created`, `.updated`, `.released`, `.canceled`, `.completed` | a smaller plan waiting for the next billing date: stored as `nextPlan`, or cleared                                                                                                                                                       |
| `invoice.paid`                                                                      | stores the subscription; queues the invoice email (once per invoice)                                                                                                                                                                     |
| `invoice.upcoming`                                                                  | a few days before a renewal: re-reads the subscription, and unless it is cancelled, not active or £0, queues "Your next payment" to the owners (once per renewal), amount from a fresh preview (VAT and a waiting smaller plan included) |
| `invoice.payment_failed`                                                            | stores the subscription (past_due); queues the payment-failed email (once per invoice)                                                                                                                                                   |
| `invoice.finalized`, `invoice.payment_action_required`                              | stores the subscription                                                                                                                                                                                                                  |
| `customer.updated`, `payment_method.attached`                                       | stores the default card                                                                                                                                                                                                                  |
| `charge.refunded`, `charge.dispute.created`                                         | logged as a warning for staff, who act in Stripe                                                                                                                                                                                         |

How each is handled once and in any order:

- the webhook checks the signature on the raw body first (`stripe-webhook.controller.ts`); a bad one is a 400
  and nothing is stored;
- the event id is inserted into `stripe_events`; Stripe resending it finds the id and queues nothing more;
- the `billing.event` job id is the event id, so one event is one job; it retries for about two hours;
- the worker reads the event back from Stripe, then reads the subscription or customer afresh, so an old event
  arriving late stores today's state, not yesterday's;
- a plan change adds extra emails only from the update that moved the plan (matched on the plan it read), so two
  webhooks for one upgrade add them once;
- emails are keyed by invoice and owner (`libs/application-generic/src/notify/email-outbox.ts`), so each is sent once.

## Collections

| Collection         | Holds                                                                                                                                                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `billing_accounts` | one per workspace: status (`trial` or Stripe's), the trial's end and emails, Stripe customer and subscription, plan (lookup key, emails a month, price), current billing period, cancel at period end, card brand and last 4 |
| `stripe_events`    | every accepted webhook event id, its type, when it arrived and was handled, and which workspace it was about; no payload                                                                                                     |
| `credit_accounts`  | one allowance row per period: `trial`, or the paid month's start day (`2026-11-19`)                                                                                                                                          |

## Settings

`STRIPE_SECRET_KEY` (a restricted key), `STRIPE_WEBHOOK_SECRET`, `STRIPE_PUBLIC_KEY` (the publishable key, sent to
the app's payment form). Billing is on when the secret key is set; the other two are then required.

## Stripe dashboard

One product, Leadoko, with the monthly GBP prices (lookup keys `lo_emails_<n>_monthly`, metadata
`emails_per_month`). Stripe Tax on, prices exclusive of tax. Smart Retries on; after the last retry, mark the
subscription unpaid. Stripe's own customer emails for failed payments and invoices are off: we send our own.
Branding (logo, `#0E1B2C`, `#E3262F`) shows on the invoice PDF and the card box.
Billing settings, Subscriptions: **upcoming renewal events** on (7 days before); that is what sends `invoice.upcoming`.
Stripe's own renewal reminder emails stay off: we send our own.

## Not built yet

- The website's pricing page still shows its own copy of the prices (`apps/web/src/constants/pricing.ts`); it should
  read `GET /billing/plans` instead.
- Changing the trial's 14 days or 100 emails needs a code change (`trial.ts`); a setting staff can change is next.
