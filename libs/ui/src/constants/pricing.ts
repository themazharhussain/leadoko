/**
 * Plans: you pay for emails sent, mailboxes are free and unlimited.
 *
 * Display only. The server owns real prices and re-validates the plan at
 * checkout, so never charge or compute a bill from these numbers.
 */

/**
 * Leadoko is not VAT registered yet, so UK prices are the whole price. The day it registers (over £90,000 of sales in
 * 12 months): set this to true, and add the United Kingdom with the VAT number in Stripe, Tax, Locations. Then every
 * price says "plus VAT" and Stripe adds it. Invoices and billing emails follow what Stripe actually charged.
 */
export const VAT_REGISTERED = false;

/** " plus VAT" after a UK price once Leadoko is VAT registered; nothing before. */
export const PLUS_VAT = VAT_REGISTERED ? ' plus VAT' : '';

export const PLAN_TIERS = [1_000, 2_500, 5_000, 10_000, 25_000] as const;

export type CurrencyCode = 'GBP' | 'USD' | 'EUR';

type CurrencyPricing = {
  symbol: string;
  /** Monthly price for each tier, same order as PLAN_TIERS. */
  monthly: readonly number[];
  /** Minor unit shown for the per-email price ("p", "¢", "c"). */
  minorUnit: string;
  /** UK prices are shown before VAT, once Leadoko is VAT registered. */
  plusVat: boolean;
};

export const PRICING: Record<CurrencyCode, CurrencyPricing> = {
  GBP: { symbol: '£', monthly: [79, 179, 299, 499, 999], minorUnit: 'p', plusVat: VAT_REGISTERED },
  USD: { symbol: '$', monthly: [99, 229, 389, 649, 1299], minorUnit: '¢', plusVat: false },
  EUR: { symbol: '€', monthly: [89, 209, 349, 579, 1149], minorUnit: 'c', plusVat: false },
};

export const CURRENCIES = Object.keys(PRICING) as CurrencyCode[];

/**
 * Campaign emails a ready mailbox sends a day: 5 new people (backend COLD_NEW_FIRST_EMAILS_MAX) and their follow-ups
 * on day 3, 5 and 7, about 20 a day, about 440 a month on working days.
 */
export const SAFE_DAILY_PER_MAILBOX = 20;

/** Above the top tier we talk to people instead. */
export const TOP_TIER = PLAN_TIERS[PLAN_TIERS.length - 1];
