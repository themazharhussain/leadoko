import { apiRequest } from '@leadoko/ui/utils/apiClient';

// Billing (backend libs/billing, docs/billing.md). Every change asks Stripe; Stripe's webhook brings the result back,
// so after a change the page reads GET /billing again until it shows.

export type PlanState = 'trial' | 'trial_ended' | 'active' | 'payment_due' | 'stopped';

export type Billing = {
  state: PlanState;
  trial: { endsAt: string; emails: number };
  plan: { lookupKey: string; emailsPerMonth: number; amountMinor: number; currency: string } | null;
  usage: { used: number; allowance: number; resetsAt: string | null; canSend: boolean };
  renewsAt: string | null;
  // A smaller plan waiting for the next billing date; this month stays on the plan paid for.
  nextPlan: { lookupKey: string; emailsPerMonth: number; amountMinor: number; startsAt: string } | null;
  cancelAtPeriodEnd: boolean;
  // A monthly payment failed and is still unpaid: "Pay now" can settle it.
  owing: boolean;
  card: { brand: string; last4: string; expMonth: number; expYear: number } | null;
  publishableKey: string | null;
};

export type Plan = {
  lookupKey: string;
  priceId: string;
  emailsPerMonth: number;
  amountMinor: number;
  currency: string;
};

export type Invoice = {
  id: string;
  number: string;
  date: string;
  totalMinor: number;
  // The VAT inside the total; 0 while Leadoko is not VAT registered.
  taxMinor: number;
  currency: string;
  status: string;
  pdfUrl: string | null;
};

export const getBilling = () => apiRequest<Billing>('/billing');
export const listPlans = () => apiRequest<Plan[]>('/billing/plans');

/** A Checkout Session for our payment form; its client secret starts Stripe's card box. */
export const startCheckout = (lookupKey: string) =>
  apiRequest<{ clientSecret: string }>('/billing/checkout', { method: 'POST', body: { lookupKey } });

/** The name and address Stripe already has for this workspace, from when it paid. */
export type SavedBillingAddress = {
  name: string;
  country: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postalCode: string;
};

/** A payment or card session for our card form; a card change also brings back the saved address. */
export type CardSession = { clientSecret: string; billingAddress?: SavedBillingAddress | null };

/** A setup Checkout Session for saving a new card. */
export const startCardChange = () => apiRequest<CardSession>('/billing/card', { method: 'POST', body: {} });

/** A card charge's result: done, or the bank's check (3D Secure) to open with Stripe.js. */
export type ChargeReply = { ok: true; cardCheckSecret?: string };

export const changePlan = (lookupKey: string) =>
  apiRequest<ChargeReply>('/billing/plan', { method: 'POST', body: { lookupKey } });

/** Pay now: charges the unpaid invoice after a failed monthly payment. */
export const payNow = () => apiRequest<ChargeReply>('/billing/pay', { method: 'POST', body: {} });

export const cancelPlan = () => apiRequest<{ ok: true }>('/billing/cancel', { method: 'POST', body: {} });
export const resumePlan = () => apiRequest<{ ok: true }>('/billing/resume', { method: 'POST', body: {} });

export const listInvoices = (cursor?: string) =>
  apiRequest<{ items: Invoice[]; nextCursor: string | null }>(
    `/billing/invoices${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`
  );
