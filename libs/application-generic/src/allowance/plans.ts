// Plans by emails a month (outreach.md §8; the pricing page shows the same tiers). Every campaign email counts,
// follow-ups included; warm-up emails never do.
export const EMAIL_PLAN_TIERS = [1_000, 2_500, 5_000, 10_000, 25_000] as const;
// Only a fallback: a paid month whose Stripe price had no email count gets the smallest plan's. The trial's emails
// are in libs/application-generic/src/billing/trial.ts.
export const DEFAULT_EMAIL_ALLOWANCE = EMAIL_PLAN_TIERS[0];

/** The YYYY-MM a local day (YYYY-MM-DD) belongs to. */
export function monthOf(dayKey: string): string {
  return dayKey.slice(0, 7);
}
