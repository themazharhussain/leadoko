import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Stripe from 'stripe';
import { AllowanceService } from '../allowance/allowance.service.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { AppError } from '../errors/error-codes.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { isUpgrade, OWING, planState } from './billing-rules.js';
import { type BillingAccountDoc, BillingSyncService } from './billing-sync.service.js';
import { type InvoiceView, listInvoices } from './invoices.js';
import { type Plan, PlansService } from './plans.service.js';
import { STRIPE, type StripeClient } from './stripe.client.js';

// What a customer can do about their plan (docs/billing.md). None of these change our records directly: each asks
// Stripe, and Stripe's webhook (billing-events.service.ts) brings the result back. The page shows the change once it
// has arrived, which takes a second or two.

const PAYING = ['active', 'past_due', 'incomplete'] as const;

/** A card charge's result for the app: nothing to do, or the bank's check (3D Secure) to open with Stripe.js. */
export type ChargeOutcome = { cardCheckSecret?: string };

export type BillingView = {
  state: ReturnType<typeof planState>;
  trial: { endsAt: string; emails: number };
  plan: { lookupKey: string; emailsPerMonth: number; amountMinor: number; currency: string } | null;
  usage: { used: number; allowance: number; resetsAt: string | null; canSend: boolean };
  renewsAt: string | null;
  // A smaller plan waiting for the next billing date; this month stays as paid for.
  nextPlan: { lookupKey: string; emailsPerMonth: number; amountMinor: number; startsAt: string } | null;
  cancelAtPeriodEnd: boolean;
  // A monthly payment failed and is still unpaid, so "Pay now" can settle it (not after a cancelled plan ended).
  owing: boolean;
  card: { brand: string; last4: string; expMonth: number; expYear: number } | null;
  // For the payment form; the publishable key is public by design.
  publishableKey: string | null;
};

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(STRIPE) private readonly stripe: StripeClient | null,
    private readonly sync: BillingSyncService,
    private readonly plans: PlansService,
    private readonly allowance: AllowanceService,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  async view(workspace: ActiveWorkspace, now = new Date()): Promise<BillingView> {
    const account = await this.sync.ensure(workspace.id, now);
    const balance = await this.allowance.balance(workspace.id, now);
    const hasPlan = account.status !== 'trial' && account.emailsPerMonth && account.lookupKey;
    return {
      state: planState(account, now),
      trial: { endsAt: account.trialEndsAt.toISOString(), emails: account.trialEmails },
      plan: hasPlan
        ? {
            lookupKey: account.lookupKey ?? '',
            emailsPerMonth: account.emailsPerMonth ?? 0,
            amountMinor: account.amountMinor ?? 0,
            currency: account.currency ?? 'gbp',
          }
        : null,
      usage: {
        used: balance.used,
        allowance: balance.allowance,
        resetsAt: balance.resetsAt?.toISOString() ?? null,
        canSend: balance.canSend,
      },
      renewsAt: account.status === 'trial' ? null : (account.periodEnd?.toISOString() ?? null),
      nextPlan: account.nextPlan
        ? {
            lookupKey: account.nextPlan.lookupKey,
            emailsPerMonth: account.nextPlan.emailsPerMonth,
            amountMinor: account.nextPlan.amountMinor,
            startsAt: account.nextPlan.startsAt.toISOString(),
          }
        : null,
      cancelAtPeriodEnd: account.cancelAtPeriodEnd,
      owing: (OWING as readonly string[]).includes(account.status),
      card: account.card ?? null,
      publishableKey: this.config.STRIPE_PUBLIC_KEY ?? null,
    };
  }

  /** Remembers who asked for a billing change, so the audit log names them when Stripe confirms it (billing-audit.ts). */
  async noteRequest(workspace: ActiveWorkspace, userId: string): Promise<void> {
    await this.sync.ensure(workspace.id);
    await this.db.billingAccount.updateMany({
      where: { workspaceId: workspace.id },
      data: { requestedBy: { userId, at: new Date() } },
    });
  }

  async listPlans(): Promise<Plan[]> {
    return this.plans.list();
  }

  /** Starts paying for a plan: a Checkout Session our own payment form completes. Returns its client secret. */
  async startCheckout(workspace: ActiveWorkspace, payer: { email: string; name: string }, lookupKey: string) {
    const account = await this.sync.ensure(workspace.id);
    if ((PAYING as readonly string[]).includes(account.status)) throw new AppError('BILLING_ALREADY_SUBSCRIBED');
    const plan = await this.plans.byLookupKey(lookupKey);
    const customerId = await this.customerFor(account, payer);
    const session = await this.client().checkout.sessions.create({
      ui_mode: 'elements',
      mode: 'subscription',
      customer: customerId,
      client_reference_id: workspace.id,
      line_items: [{ price: plan.priceId, quantity: 1 }],
      // The workspace travels on the subscription, so every later webhook finds its workspace without a lookup.
      subscription_data: { metadata: { workspaceId: workspace.id } },
      metadata: { workspaceId: workspace.id },
      // A card only: our form has the card box alone, no wallet or pay-later tabs.
      allowed_payment_method_types: ['card'],
      automatic_tax: { enabled: true },
      billing_address_collection: 'required',
      customer_update: { address: 'auto', name: 'auto' },
      return_url: `${this.webUrl()}/settings?paid={CHECKOUT_SESSION_ID}`,
    });
    return { clientSecret: session.client_secret ?? '' };
  }

  /** Starts saving a new card: a setup Checkout Session; its webhook makes the card the one every payment uses. */
  async startCardChange(workspace: ActiveWorkspace) {
    const account = await this.sync.ensure(workspace.id);
    if (!account.stripeCustomerId) throw new AppError('BILLING_NO_PLAN');
    const session = await this.client().checkout.sessions.create({
      ui_mode: 'elements',
      mode: 'setup',
      allowed_payment_method_types: ['card'],
      customer: account.stripeCustomerId,
      currency: account.currency ?? 'gbp',
      metadata: { workspaceId: workspace.id },
      setup_intent_data: { metadata: { workspaceId: workspace.id } },
      return_url: `${this.webUrl()}/settings?card={CHECKOUT_SESSION_ID}`,
    });
    // The name and address Stripe already has (given when they paid), so the card form need not ask for a country.
    const customer = await this.client().customers.retrieve(account.stripeCustomerId);
    const saved = customer.deleted ? null : customer;
    const billingAddress = saved?.address?.country
      ? {
          name: saved.name ?? '',
          country: saved.address.country,
          line1: saved.address.line1 ?? '',
          line2: saved.address.line2 ?? '',
          city: saved.address.city ?? '',
          state: saved.address.state ?? '',
          postalCode: saved.address.postal_code ?? '',
        }
      : null;
    return { clientSecret: session.client_secret ?? '', billingAddress };
  }

  /**
   * Moves to another plan, the way Claude, ChatGPT and most SaaS do (docs/billing.md):
   * - bigger: starts now; Stripe charges the rest of the month at once and the extra emails arrive with the webhook;
   * - smaller: waits for the next billing date (a Stripe subscription schedule), as this month is already paid for.
   *   Until then the bigger plan stays, so going back up costs nothing and nobody pays twice;
   * - the plan they are on, while a smaller one is waiting: keeps it (the waiting change is dropped).
   */
  async changePlan(workspace: ActiveWorkspace, lookupKey: string): Promise<ChargeOutcome> {
    const account = await this.paying(workspace);
    const plan = await this.plans.byLookupKey(lookupKey);
    const subscription = await this.client().subscriptions.retrieve(account.subscriptionId ?? '');
    const item = subscription.items.data[0];
    if (!item) throw new AppError('BILLING_NO_PLAN');
    const scheduleId = idOf(subscription.schedule);
    if (item.price.id === plan.priceId) {
      if (!scheduleId) throw new AppError('BILLING_SAME_PLAN');
      await this.client().subscriptionSchedules.release(scheduleId);
      return {};
    }
    const currentEmails = Number.parseInt(item.price.metadata.emails_per_month ?? '', 10) || account.emailsPerMonth;
    if (isUpgrade(currentEmails, plan.emailsPerMonth)) {
      // A waiting smaller plan is dropped first: the bigger plan replaces it, starting now.
      if (scheduleId) await this.client().subscriptionSchedules.release(scheduleId);
      const updated = await this.client().subscriptions.update(subscription.id, {
        items: [{ id: item.id, price: plan.priceId }],
        proration_behavior: 'always_invoice',
        // A bigger plan that cannot be paid stays as it was, instead of giving emails nobody paid for.
        payment_behavior: 'pending_if_incomplete',
      });
      this.logger.log(
        { workspaceId: workspace.id, from: item.price.lookup_key, to: lookupKey },
        'Bigger plan asked of Stripe'
      );
      // Paid at once: nothing pending. Otherwise the card was declined, or the bank wants to check it.
      return updated.pending_update ? this.chargeOutcome(idOf(updated.latest_invoice)) : {};
    }
    await this.scheduleSmallerPlan(subscription, item, scheduleId, plan.priceId);
    this.logger.log(
      { workspaceId: workspace.id, from: item.price.lookup_key, to: lookupKey },
      'Smaller plan scheduled for the next billing date'
    );
    return {};
  }

  /**
   * "Pay now" after a failed monthly payment: charges the unpaid invoice to the saved card at once, instead of
   * waiting for Stripe's next retry. Paid, Stripe's webhook brings the plan back to active.
   */
  async payNow(workspace: ActiveWorkspace): Promise<ChargeOutcome> {
    const account = await this.sync.ensure(workspace.id);
    if (!account.subscriptionId || !(OWING as readonly string[]).includes(account.status)) {
      throw new AppError('BILLING_NOTHING_DUE');
    }
    const subscription = await this.client().subscriptions.retrieve(account.subscriptionId);
    const invoiceId = idOf(subscription.latest_invoice);
    const invoice = invoiceId ? await this.client().invoices.retrieve(invoiceId) : null;
    if (!invoice?.id || invoice.status !== 'open') throw new AppError('BILLING_NOTHING_DUE');
    try {
      await this.client().invoices.pay(invoice.id);
    } catch (error) {
      // A decline or a bank check comes back as an error; what happened is read from the payment below.
      this.logger.warn({ workspaceId: workspace.id, err: error }, 'Pay now: the card was not charged');
    }
    return this.chargeOutcome(invoice.id);
  }

  /** Cancels at the end of the month already paid for; sending carries on until then. A waiting smaller plan goes. */
  async cancel(workspace: ActiveWorkspace): Promise<void> {
    const account = await this.paying(workspace);
    await this.releaseSchedule(account.subscriptionId ?? '');
    await this.client().subscriptions.update(account.subscriptionId ?? '', { cancel_at_period_end: true });
  }

  /** "Keep my plan": takes back a cancellation, or a smaller plan waiting for the next billing date. */
  async resume(workspace: ActiveWorkspace): Promise<void> {
    const account = await this.paying(workspace);
    await this.releaseSchedule(account.subscriptionId ?? '');
    if (account.cancelAtPeriodEnd) {
      await this.client().subscriptions.update(account.subscriptionId ?? '', { cancel_at_period_end: false });
    }
  }

  // This month stays on the plan paid for; the smaller plan starts at the next billing date, with no charge or credit.
  private async scheduleSmallerPlan(
    subscription: Stripe.Subscription,
    item: Stripe.SubscriptionItem,
    scheduleId: string | undefined,
    priceId: string
  ): Promise<void> {
    const schedule = scheduleId
      ? await this.client().subscriptionSchedules.retrieve(scheduleId)
      : await this.client().subscriptionSchedules.create({ from_subscription: subscription.id });
    const metadata = { workspaceId: subscription.metadata.workspaceId ?? '' };
    await this.client().subscriptionSchedules.update(schedule.id, {
      end_behavior: 'release',
      proration_behavior: 'none',
      phases: [
        {
          items: [{ price: item.price.id, quantity: 1 }],
          start_date: schedule.phases[0]?.start_date ?? item.current_period_start,
          end_date: item.current_period_end,
          automatic_tax: { enabled: true },
          metadata,
        },
        {
          items: [{ price: priceId, quantity: 1 }],
          duration: { interval: 'month', interval_count: 1 },
          automatic_tax: { enabled: true },
          metadata,
        },
      ],
    });
  }

  // What happened to an invoice's card payment: paid, waiting on the bank's check (the app opens it with this secret),
  // or declined, in Stripe's own words for the customer.
  private async chargeOutcome(invoiceId: string | undefined): Promise<ChargeOutcome> {
    if (!invoiceId) throw new AppError('BILLING_CARD_DECLINED');
    const invoice = await this.client().invoices.retrieve(invoiceId, {
      expand: ['payments.data.payment.payment_intent'],
    });
    if (invoice.status === 'paid') return {};
    const intent = (invoice.payments?.data ?? [])
      .map((payment) => payment.payment.payment_intent)
      .find((each): each is Stripe.PaymentIntent => typeof each === 'object' && each !== null);
    if (intent?.status === 'processing' || intent?.status === 'succeeded') return {};
    if (intent?.status === 'requires_action' && intent.client_secret) return { cardCheckSecret: intent.client_secret };
    const reason = intent?.last_payment_error?.message;
    throw new AppError('BILLING_CARD_DECLINED', reason ? `Sorry, ${lowerFirst(reason)} Try another card.` : undefined);
  }

  private async releaseSchedule(subscriptionId: string): Promise<void> {
    const subscription = await this.client().subscriptions.retrieve(subscriptionId);
    const scheduleId = idOf(subscription.schedule);
    if (scheduleId) await this.client().subscriptionSchedules.release(scheduleId);
  }

  async invoices(
    workspace: ActiveWorkspace,
    after?: string
  ): Promise<{ items: InvoiceView[]; nextCursor: string | null }> {
    const account = await this.sync.ensure(workspace.id);
    if (!account.stripeCustomerId) return { items: [], nextCursor: null };
    return listInvoices(this.client(), account.stripeCustomerId, after);
  }

  private async paying(workspace: ActiveWorkspace): Promise<BillingAccountDoc> {
    const account = await this.sync.ensure(workspace.id);
    if (!account.subscriptionId || !(PAYING as readonly string[]).includes(account.status)) {
      throw new AppError('BILLING_NO_PLAN');
    }
    return account;
  }

  // One Stripe customer per workspace: made the first time they pay, and reused for every later session.
  private async customerFor(account: BillingAccountDoc, payer: { email: string; name: string }): Promise<string> {
    if (account.stripeCustomerId) return account.stripeCustomerId;
    const customer = await this.client().customers.create(
      { email: payer.email, name: payer.name, metadata: { workspaceId: account.workspaceId } },
      // Two clicks on "Pay" make one customer, not two.
      { idempotencyKey: `customer-${account.workspaceId}` }
    );
    await this.db.billingAccount.updateMany({
      where: { workspaceId: account.workspaceId, stripeCustomerId: null },
      data: { stripeCustomerId: customer.id },
    });
    const stored = await this.db.billingAccount.findFirst({
      where: { workspaceId: account.workspaceId },
      select: { stripeCustomerId: true },
    });
    return stored?.stripeCustomerId ?? customer.id;
  }

  private webUrl(): string {
    return this.config.CUSTOMER_URL.replace(/\/+$/, '');
  }

  private client(): StripeClient {
    if (!this.stripe) throw new AppError('BILLING_OFF');
    return this.stripe;
  }
}

function idOf(value: string | { id: string } | null | undefined): string | undefined {
  return typeof value === 'string' ? value : (value?.id ?? undefined);
}

// "Your card has insufficient funds." reads on after "Sorry, " as "your card has insufficient funds."
function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
