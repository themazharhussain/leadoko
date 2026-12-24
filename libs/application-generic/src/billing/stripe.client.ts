import Stripe from 'stripe';
import type { AppConfig } from '../config/config.js';

// The one Stripe client, or null while billing is off (no STRIPE_SECRET_KEY). Its API version is the one the
// library was built for (2026-10-28), the same as our webhook endpoint's, so events and calls read the same shape.
export const STRIPE = Symbol('STRIPE');

export type StripeClient = Stripe;

const NETWORK_RETRIES = 2;
const TIMEOUT_MS = 20_000;

export function createStripeClient(config: Pick<AppConfig, 'STRIPE_SECRET_KEY'>): StripeClient | null {
  if (!config.STRIPE_SECRET_KEY) return null;
  // Retries carry Stripe's idempotency keys, so a retried create never makes two of anything.
  return new Stripe(config.STRIPE_SECRET_KEY, { maxNetworkRetries: NETWORK_RETRIES, timeout: TIMEOUT_MS });
}
