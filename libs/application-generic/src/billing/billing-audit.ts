// What a customer's plan did, for the admin Activity tab (audit_log). Worked out from the billing account before and
// after a Stripe webhook synced it, so each change is logged once, whichever event brought it.

export type BillingAuditEntry = { action: string; details: Record<string, unknown> };

export type BillingSnapshot = {
  status: string;
  emailsPerMonth?: number | null;
  amountMinor?: number | null;
  currency?: string | null;
  cancelAtPeriodEnd: boolean;
  periodEnd?: Date | null;
  nextPlan?: PrismaJson.NextPlan | null;
  card?: PrismaJson.SavedCard | null;
};

// Statuses where no plan has been paid for yet, or the last one is over.
const NOT_PAYING = ['trial', 'incomplete', 'incomplete_expired', 'canceled'];

export function billingChanges(before: BillingSnapshot, after: BillingSnapshot): BillingAuditEntry[] {
  const changes: BillingAuditEntry[] = [];
  const plan = (s: BillingSnapshot) => ({ emails: s.emailsPerMonth ?? 0, amountMinor: s.amountMinor ?? 0 });
  const currency = after.currency ?? before.currency ?? 'usd';
  const wasPaying = !NOT_PAYING.includes(before.status);
  const isPaying = !NOT_PAYING.includes(after.status);

  if (!wasPaying && after.status === 'active')
    changes.push({ action: 'plan.started', details: { ...plan(after), currency } });
  if (after.status === 'canceled' && before.status !== 'canceled') {
    changes.push({ action: 'plan.ended', details: { ...plan(before), currency } });
  }
  if (wasPaying && isPaying && before.emailsPerMonth !== after.emailsPerMonth) {
    changes.push({ action: 'plan.changed', details: { from: plan(before), to: plan(after), currency } });
  }
  if (isPaying && after.nextPlan && after.nextPlan.priceId !== before.nextPlan?.priceId) {
    const { emailsPerMonth, amountMinor, startsAt } = after.nextPlan;
    changes.push({
      action: 'plan.downgrade_scheduled',
      details: { from: plan(after), to: { emails: emailsPerMonth, amountMinor }, startsAt, currency },
    });
  }
  // A waiting smaller plan dropped by the customer, not one that just started (that is plan.changed above).
  if (isPaying && before.nextPlan && !after.nextPlan && before.emailsPerMonth === after.emailsPerMonth) {
    changes.push({ action: 'plan.downgrade_cancelled', details: { emails: before.nextPlan.emailsPerMonth } });
  }
  if (isPaying && after.cancelAtPeriodEnd && !before.cancelAtPeriodEnd) {
    changes.push({ action: 'plan.cancelled', details: { endsAt: after.periodEnd } });
  }
  if (isPaying && before.cancelAtPeriodEnd && !after.cancelAtPeriodEnd)
    changes.push({ action: 'plan.resumed', details: {} });
  // The first card comes with the first payment; only a later change is news.
  if (before.card && after.card && (before.card.last4 !== after.card.last4 || before.card.brand !== after.card.brand)) {
    changes.push({ action: 'card.changed', details: { brand: after.card.brand, last4: after.card.last4 } });
  }
  return changes;
}

// Long enough for Stripe's webhook and a bank's check; short enough that a renewal next month is never theirs.
const REQUEST_WINDOW_MS = 30 * 60 * 1000;

/** The audit log's author for a change Stripe made. */
export const BILLING_AUTHOR = 'stripe';

/** Who a billing change belongs to: the person who pressed the button just before, or Stripe on its own. */
export function billingAuthor(account: { requestedBy?: PrismaJson.BillingRequest | null }, now = new Date()): string {
  const request = account.requestedBy;
  if (!request) return BILLING_AUTHOR;
  return now.getTime() - request.at.getTime() <= REQUEST_WINDOW_MS ? request.userId : BILLING_AUTHOR;
}
