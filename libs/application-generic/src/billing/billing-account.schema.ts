// One per workspace: its free trial and, once it pays, its Stripe customer and subscription (docs/billing.md).
// Everything about the subscription is copied from Stripe by the webhook (billing-sync.service.ts); the app never
// decides a plan or a status itself, so Stripe and Leadoko cannot disagree.

// 'trial' is ours; the rest are Stripe's subscription statuses.
export const BILLING_STATUSES = [
  'trial',
  'incomplete',
  'incomplete_expired',
  'active',
  'past_due',
  'unpaid',
  'canceled',
  'paused',
] as const;
export type BillingStatus = (typeof BILLING_STATUSES)[number];
