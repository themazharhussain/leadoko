// The sending plan's arithmetic (customer-email-accounts design, 12 Nov 2026). Display maths only: the server
// enforces real sending limits; these numbers tell the customer what to buy.

/** What one ready account sends a day, at the safe pace. */
export const PER_ACCOUNT_PER_DAY = 40;
/** Spare accounts on top, so one account having a bad week never sinks the daily total. */
const SPARE = 1.2;
/** Accounts per domain: more on one fresh domain puts the domain at risk. */
export const ACCOUNTS_PER_DOMAIN = 3;
/** How long a new account takes to get ready. */
export const WARMUP_DAYS = 30;

export const PLAN_CHIPS = [200, 500, 1000, 2500, 5000] as const;

export type SendingPlan = { accounts: number; domains: number };

export function planFor(perDay: number): SendingPlan {
  const accounts = Math.ceil((perDay / PER_ACCOUNT_PER_DAY) * SPARE);
  return { accounts, domains: Math.ceil(accounts / ACCOUNTS_PER_DOMAIN) };
}
