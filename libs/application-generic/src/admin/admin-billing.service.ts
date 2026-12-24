import { type BillingAccount, DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { OWING } from '../billing/billing-rules.js';
import { type InvoiceView, listInvoices } from '../billing/invoices.js';
import { STRIPE, type StripeClient } from '../billing/stripe.client.js';

export type AdminBilling = {
  amountMinor: number;
  currency: string;
  // The next monthly payment; null once a cancelled plan is ending.
  renewsAt: Date | null;
  endsAt: Date | null;
  owing: boolean;
  card: { brand: string; last4: string; expMonth: number; expYear: number } | null;
  nextPlan: { emailsPerMonth: number; amountMinor: number; startsAt: Date } | null;
};

/** What a customer pays, for staff, without a Stripe login (docs/admin.md). Reads only; never changes a plan. */
@Injectable()
export class AdminBillingService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(STRIPE) private readonly stripe: StripeClient | null
  ) {}

  async invoices(workspaceId: string, after?: string): Promise<{ items: InvoiceView[]; nextCursor: string | null }> {
    const account = await this.db.billingAccount.findFirst({
      where: { workspaceId },
      select: { stripeCustomerId: true },
    });
    if (!account?.stripeCustomerId || !this.stripe) return { items: [], nextCursor: null };
    return listInvoices(this.stripe, account.stripeCustomerId, after);
  }
}

/** The paid plan's money facts from our billing record; null on a trial or when nothing was ever paid. */
export function adminBillingOf(account: BillingAccount | null): AdminBilling | null {
  if (!account || account.status === 'trial' || !account.amountMinor) return null;
  const periodEnd = account.periodEnd ?? null;
  return {
    amountMinor: account.amountMinor,
    currency: account.currency ?? 'gbp',
    renewsAt: account.cancelAtPeriodEnd ? null : periodEnd,
    endsAt: account.cancelAtPeriodEnd ? periodEnd : null,
    owing: (OWING as readonly string[]).includes(account.status),
    card: account.card
      ? {
          brand: account.card.brand,
          last4: account.card.last4,
          expMonth: account.card.expMonth,
          expYear: account.card.expYear,
        }
      : null,
    nextPlan: account.nextPlan
      ? {
          emailsPerMonth: account.nextPlan.emailsPerMonth,
          amountMinor: account.nextPlan.amountMinor,
          startsAt: account.nextPlan.startsAt,
        }
      : null,
  };
}
