/**
 * Plans: you pay for emails sent, mailboxes are free and unlimited.
 *
 * Display only. The server owns real prices and re-validates the plan at
 * checkout, so never charge or compute a bill from these numbers.
 */

/**
 * Leadoko collects no sales tax yet, so prices are the whole price. The day it registers for sales tax, VAT or GST
 * anywhere: set this to true and add that registration in Stripe, Tax, Locations. Then every price says "plus tax"
 * and Stripe adds it where it applies. Invoices and billing emails follow what Stripe actually charged.
 */
export const TAX_REGISTERED = false;

/** " plus tax" after a price once Leadoko collects tax; nothing before. */
export const PLUS_TAX = TAX_REGISTERED ? ' plus tax' : '';

export const PLAN_TIERS = [1_000, 2_500, 5_000, 10_000, 25_000] as const;

/** Leadoko charges in US dollars only. */
export const PRICING = {
  symbol: '$',
  /** Monthly price for each tier, same order as PLAN_TIERS. */
  monthly: [99, 229, 389, 649, 1299] as readonly number[],
  /** Minor unit shown for the per-email price. */
  minorUnit: '¢',
  /** Prices are shown before tax, once Leadoko collects tax. */
  plusTax: TAX_REGISTERED,
} as const;

/**
 * Campaign emails an inbox sends a day: 5 new people (backend COLD_NEW_FIRST_EMAILS_MAX) and their follow-ups
 * on day 3, 5 and 7, about 20 a day, about 440 a month on working days.
 */
export const SAFE_DAILY_PER_MAILBOX = 20;

/** Above the top tier we talk to people instead. */
export const TOP_TIER = PLAN_TIERS[PLAN_TIERS.length - 1];
