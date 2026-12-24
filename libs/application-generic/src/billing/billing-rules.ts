// The billing rules as pure functions (docs/billing.md), tested without Stripe or a database.

export const TRIAL_PERIOD_KEY = 'trial';

export type AccountState = {
  // A text column: one of BILLING_STATUSES.
  status: string;
  trialEndsAt: Date;
  periodStart?: Date | null;
};

/** Whether campaign emails may go out: during the trial, and while the subscription is paid or being retried. */
export function sendingAllowed(account: AccountState, now: Date): boolean {
  if (account.status === 'trial') return now < account.trialEndsAt;
  return account.status === 'active' || account.status === 'past_due';
}

/** The allowance row an email counts against: the trial's, or the paid month that started on `periodStart`. */
export function periodKeyOf(account: AccountState): string {
  if (account.status === 'trial' || !account.periodStart) return TRIAL_PERIOD_KEY;
  return account.periodStart.toISOString().slice(0, 10);
}

/** What the customer sees: on trial, trial over, paying, payment due, or stopped. */
export function planState(
  account: AccountState,
  now: Date
): 'trial' | 'trial_ended' | 'active' | 'payment_due' | 'stopped' {
  if (account.status === 'trial') return now < account.trialEndsAt ? 'trial' : 'trial_ended';
  if (account.status === 'active') return 'active';
  if (account.status === 'past_due' || account.status === 'incomplete') return 'payment_due';
  return 'stopped';
}

/**
 * How many more emails this month gets when the plan changes mid-month: a bigger plan adds the difference at once; a
 * smaller one keeps this month as it is and starts at the next payment, as the customer already paid for it.
 */
export function emailsToAddNow(previousPerMonth: number | null | undefined, nextPerMonth: number): number {
  if (previousPerMonth == null) return 0;
  return Math.max(0, nextPerMonth - previousPerMonth);
}

/** Whether a plan change is an upgrade, charged now, or a downgrade, which starts at the next payment. */
export function isUpgrade(currentPerMonth: number | null | undefined, nextPerMonth: number): boolean {
  return currentPerMonth == null || nextPerMonth > currentPerMonth;
}

// A monthly payment failed: Stripe is retrying (past_due) or has given up (unpaid). "Pay now" can settle it.
export const OWING = ['past_due', 'unpaid'] as const;
