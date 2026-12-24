import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../errors/error-codes.js';
import { STRIPE, type StripeClient } from './stripe.client.js';

// The plans on sale, read from Stripe (docs/billing.md): every active monthly price whose lookup key starts with
// `lo_emails_` and whose metadata says how many emails it gives. An admin changes a price in Stripe and it shows here,
// in the app and on the website, within a few minutes; nothing is copied into our code.

export const PLAN_LOOKUP_PREFIX = 'lo_emails_';
const CACHE_MS = 5 * 60_000;

export type Plan = {
  lookupKey: string;
  priceId: string;
  emailsPerMonth: number;
  amountMinor: number;
  currency: string;
};

@Injectable()
export class PlansService {
  private cache: { at: number; plans: Plan[] } | null = null;

  constructor(@Inject(STRIPE) private readonly stripe: StripeClient | null) {}

  /** The plans on sale, smallest first. */
  async list(now = Date.now()): Promise<Plan[]> {
    if (this.cache && now - this.cache.at < CACHE_MS) return this.cache.plans;
    const prices = await this.client().prices.list({ active: true, type: 'recurring', limit: 100 });
    const plans = prices.data
      .map((price) => toPlan(price))
      .filter((plan): plan is Plan => plan !== null)
      .sort((a, b) => a.emailsPerMonth - b.emailsPerMonth);
    this.cache = { at: now, plans };
    return plans;
  }

  /** One plan by its lookup key; NOT_FOUND for a key that is not on sale. */
  async byLookupKey(lookupKey: string): Promise<Plan> {
    const plan = (await this.list()).find((each) => each.lookupKey === lookupKey);
    if (!plan) throw new AppError('NOT_FOUND');
    return plan;
  }

  private client(): StripeClient {
    if (!this.stripe) throw new AppError('BILLING_OFF');
    return this.stripe;
  }
}

/** A Stripe price as a plan, or null when it is not one of ours (other prefix, not monthly, no email count). */
export function toPlan(price: {
  id: string;
  lookup_key: string | null;
  unit_amount: number | null;
  currency: string;
  recurring: { interval: string } | null;
  metadata: Record<string, string>;
}): Plan | null {
  if (!price.lookup_key?.startsWith(PLAN_LOOKUP_PREFIX) || price.recurring?.interval !== 'month') return null;
  const emailsPerMonth = Number.parseInt(price.metadata.emails_per_month ?? '', 10);
  if (!Number.isInteger(emailsPerMonth) || emailsPerMonth <= 0 || price.unit_amount === null) return null;
  return {
    lookupKey: price.lookup_key,
    priceId: price.id,
    emailsPerMonth,
    amountMinor: price.unit_amount,
    currency: price.currency,
  };
}
