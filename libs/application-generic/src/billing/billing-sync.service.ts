import { type BillingAccount, DB, type Db, isUniqueViolation, Prisma } from '@leadoko/dal/db';
import { isId } from '@leadoko/dal/ids';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Stripe from 'stripe';
import { AllowanceService } from '../allowance/allowance.service.js';
import { acrossWorkspaces } from '../db/tenancy.js';
import { AuditService } from '../workspaces/audit.service.js';
import { BILLING_STATUSES, type BillingStatus } from './billing-account.schema.js';
import { type BillingSnapshot, billingAuthor, billingChanges } from './billing-audit.js';
import { emailsToAddNow, periodKeyOf } from './billing-rules.js';
import { STRIPE, type StripeClient } from './stripe.client.js';
import { newTrialAccount } from './trial.js';

// Copies Stripe's truth into the billing account (docs/billing.md). Every change of plan, status, billing date or card
// arrives here from a webhook, always as the subscription or customer freshly read from Stripe, so webhooks arriving
// late or out of order can never leave an old state behind.

export type BillingAccountDoc = BillingAccount;

@Injectable()
export class BillingSyncService {
  private readonly logger = new Logger(BillingSyncService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(STRIPE) private readonly stripe: StripeClient | null,
    private readonly allowance: AllowanceService,
    private readonly audit: AuditService
  ) {}

  /** The account for a Stripe customer or a subscription's workspace, or null when it is not one of ours. */
  async accountFor(ref: {
    workspaceId?: string | null;
    customerId?: string | null;
  }): Promise<BillingAccountDoc | null> {
    const { workspaceId } = ref;
    // The metadata is text from Stripe; a value that is not an id belongs to no workspace of ours.
    if (workspaceId && isId(workspaceId)) {
      const byWorkspace = await acrossWorkspaces('a Stripe webhook names its workspace in our metadata', () =>
        this.db.billingAccount.findFirst({ where: { workspaceId } })
      );
      if (byWorkspace) return byWorkspace;
    }
    const { customerId } = ref;
    if (!customerId) return null;
    return acrossWorkspaces('a Stripe webhook names a customer, which belongs to one workspace', () =>
      this.db.billingAccount.findFirst({ where: { stripeCustomerId: customerId } })
    );
  }

  /** Reads the subscription afresh from Stripe and stores it; returns the workspace it belongs to. */
  async syncSubscription(subscriptionId: string, now = new Date()): Promise<string | null> {
    const subscription = await this.client().subscriptions.retrieve(subscriptionId, {
      expand: ['default_payment_method', 'schedule'],
    });
    const customerId = idOf(subscription.customer);
    const account = await this.accountFor({ workspaceId: subscription.metadata.workspaceId, customerId });
    if (!account) {
      this.logger.warn({ subscriptionId }, 'A subscription for no workspace of ours; ignored');
      return null;
    }
    const item = subscription.items.data[0];
    if (!item) return account.workspaceId;
    const price = item.price;
    const emailsPerMonth = Number.parseInt(price.metadata.emails_per_month ?? '', 10) || account.emailsPerMonth;
    const periodStart = new Date(item.current_period_start * 1000);
    const next = {
      status: statusOf(subscription.status),
      stripeCustomerId: customerId,
      subscriptionId: subscription.id,
      priceId: price.id,
      lookupKey: price.lookup_key ?? undefined,
      emailsPerMonth,
      amountMinor: price.unit_amount ?? undefined,
      currency: price.currency,
      periodStart,
      periodEnd: new Date(item.current_period_end * 1000),
      cancelAtPeriodEnd: subscription.cancel_at_period_end || subscription.cancel_at !== null,
      syncedAt: now,
      ...cardOf(subscription.default_payment_method),
    };
    const nextPlan = await this.nextPlanOf(subscription.schedule, next.periodEnd, price.id);
    const data = { ...next, nextPlan: nextPlan ?? Prisma.DbNull };
    // Matched on what was read, so of two webhooks syncing the same upgrade only one adds the extra emails. The one
    // write that matched logs the change, against the account as it was read just before.
    const { count } = await this.db.billingAccount.updateMany({
      where: {
        id: account.id,
        workspaceId: account.workspaceId,
        emailsPerMonth: account.emailsPerMonth,
        priceId: account.priceId,
      },
      data,
    });
    if (count === 0) {
      // Another webhook moved the plan first: store this state anyway, logged against what is there now.
      const before = await this.db.billingAccount.findFirst({
        where: { id: account.id, workspaceId: account.workspaceId },
      });
      await this.db.billingAccount.updateMany({ where: { id: account.id, workspaceId: account.workspaceId }, data });
      if (before) await this.recordChanges(before, { ...before, ...next, nextPlan });
      return account.workspaceId;
    }
    await this.recordChanges(account, { ...account, ...next, nextPlan });
    // A bigger plan in the same paid month adds its extra emails now; a smaller one waits for the next payment.
    const samePeriod = account.periodStart?.getTime() === periodStart.getTime();
    const extra = samePeriod ? emailsToAddNow(account.emailsPerMonth, emailsPerMonth ?? 0) : 0;
    if (extra > 0) await this.allowance.addEmails(account.workspaceId, periodKeyOf({ ...account, ...next }), extra);
    this.logger.log(
      { workspaceId: account.workspaceId, status: next.status, lookupKey: next.lookupKey, extra },
      'Subscription synced from Stripe'
    );
    return account.workspaceId;
  }

  /**
   * The smaller plan a subscription schedule moves to at the next billing date, if one is waiting: the first phase
   * starting at or after this period's end with another price. None once the schedule is released or done.
   */
  private async nextPlanOf(
    schedule: string | Stripe.SubscriptionSchedule | null,
    periodEnd: Date,
    currentPriceId: string
  ): Promise<PrismaJson.NextPlan | null> {
    if (!schedule || typeof schedule === 'string') return null;
    if (schedule.status !== 'active' && schedule.status !== 'not_started') return null;
    const endsAt = periodEnd.getTime() / 1000;
    const phase = schedule.phases.find((each) => each.start_date >= endsAt);
    const priceId = idOf(phase?.items[0]?.price);
    if (!phase || !priceId || priceId === currentPriceId) return null;
    const price = await this.client().prices.retrieve(priceId);
    const emailsPerMonth = Number.parseInt(price.metadata.emails_per_month ?? '', 10);
    if (!emailsPerMonth || !price.lookup_key) return null;
    return {
      priceId,
      lookupKey: price.lookup_key,
      emailsPerMonth,
      amountMinor: price.unit_amount ?? 0,
      startsAt: new Date(phase.start_date * 1000),
    };
  }

  /** Reads the customer's default card afresh from Stripe and stores it. */
  async syncCard(customerId: string): Promise<string | null> {
    const account = await this.accountFor({ customerId });
    if (!account) return null;
    const customer = await this.client().customers.retrieve(customerId, {
      expand: ['invoice_settings.default_payment_method'],
    });
    if (customer.deleted) return account.workspaceId;
    const card = cardOf(customer.invoice_settings.default_payment_method);
    if (card.card) {
      const before = await this.db.billingAccount.findFirst({
        where: { id: account.id, workspaceId: account.workspaceId },
      });
      await this.db.billingAccount.updateMany({
        where: { id: account.id, workspaceId: account.workspaceId },
        data: card,
      });
      if (before) await this.recordChanges(before, { ...before, ...card });
    }
    return account.workspaceId;
  }

  /**
   * Makes a card saved through the card form the one every payment uses: the customer's default and the
   * subscription's. Stripe then sends customer.updated, which stores it here.
   */
  async useSavedCard(setupIntentId: string): Promise<string | null> {
    const intent = await this.client().setupIntents.retrieve(setupIntentId);
    const paymentMethod = idOf(intent.payment_method);
    const customerId = idOf(intent.customer);
    if (!paymentMethod || !customerId) return null;
    const account = await this.accountFor({ customerId });
    if (!account) return null;
    await this.client().customers.update(customerId, { invoice_settings: { default_payment_method: paymentMethod } });
    if (account.subscriptionId) {
      const subscription = await this.client().subscriptions.update(account.subscriptionId, {
        default_payment_method: paymentMethod,
      });
      // A waiting smaller plan carries its own copy of the card; it gets the new one too, or the old card would
      // come back when the smaller plan starts.
      const scheduleId = idOf(subscription.schedule);
      if (scheduleId) {
        await this.client().subscriptionSchedules.update(scheduleId, {
          default_settings: { default_payment_method: paymentMethod },
        });
      }
    }
    return this.syncCard(customerId);
  }

  /** Logs what changed to the workspace's audit log, by whoever asked for it (billingAuthor). */
  private async recordChanges(before: BillingAccountDoc, after: BillingSnapshot): Promise<void> {
    for (const change of billingChanges(before, after)) {
      await this.audit.record({ workspaceId: before.workspaceId, userId: billingAuthor(before), ...change });
    }
  }

  /** The account a workspace has, made as a trial the first time it is asked for. */
  async ensure(workspaceId: string, now = new Date()): Promise<BillingAccountDoc> {
    try {
      return await this.db.billingAccount.upsert({
        where: { workspaceId },
        create: newTrialAccount(workspaceId, now),
        update: {},
      });
    } catch (error) {
      // Two first requests at once: the other one made it.
      if (!isUniqueViolation(error)) throw error;
      const account = await this.db.billingAccount.findFirst({ where: { workspaceId } });
      if (!account) throw new Error('Billing account could not be read');
      return account;
    }
  }

  private client(): StripeClient {
    if (!this.stripe) throw new Error('Billing is off: STRIPE_SECRET_KEY is not set');
    return this.stripe;
  }
}

function idOf(value: string | { id: string } | null | undefined): string | undefined {
  if (!value) return undefined;
  return typeof value === 'string' ? value : value.id;
}

function statusOf(status: Stripe.Subscription.Status): BillingStatus {
  return (BILLING_STATUSES as readonly string[]).includes(status) ? (status as BillingStatus) : 'incomplete';
}

/** The card part of an update, or nothing when the payment method is not a card. */
function cardOf(method: string | Stripe.PaymentMethod | null | undefined): { card?: PrismaJson.SavedCard } {
  if (!method || typeof method === 'string' || !method.card) return {};
  const { brand, last4, exp_month, exp_year } = method.card;
  return { card: { brand: brandName(brand), last4, expMonth: exp_month, expYear: exp_year } };
}

const BRANDS: Record<string, string> = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express' };

function brandName(brand: string): string {
  return BRANDS[brand] ?? brand.charAt(0).toUpperCase() + brand.slice(1);
}
