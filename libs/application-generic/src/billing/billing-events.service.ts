import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Stripe from 'stripe';
import { AuditService } from '../workspaces/audit.service.js';
import { billingAuthor } from './billing-audit.js';
import { BillingEmailsService } from './billing-emails.service.js';
import { parseBillingEventJob } from './billing-event-job.js';
import { type BillingAccountDoc, BillingSyncService } from './billing-sync.service.js';
import { STRIPE, type StripeClient } from './stripe.client.js';

// What each Stripe webhook event does (docs/billing.md, Webhooks). Every one is handled at most once (stripe_events),
// and every one re-reads the subscription or customer from Stripe before storing it, so the order events arrive in
// never matters.

export type BillingEventOutcome = 'handled' | 'already_handled' | 'ignored' | 'dropped';

@Injectable()
export class BillingEventsService {
  private readonly logger = new Logger(BillingEventsService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(STRIPE) private readonly stripe: StripeClient | null,
    private readonly sync: BillingSyncService,
    private readonly emails: BillingEmailsService,
    private readonly audit: AuditService
  ) {}

  async handle(payload: unknown): Promise<BillingEventOutcome> {
    const job = parseBillingEventJob(payload);
    if (!job || !this.stripe) return 'dropped';
    const stored = await this.db.stripeEvent.findUnique({ where: { id: job.eventId } });
    if (stored?.handledAt) return 'already_handled';
    const event = await this.stripe.events.retrieve(job.eventId);
    const workspaceId = await this.act(event);
    const handled = { handledAt: new Date(), ...(workspaceId ? { aboutWorkspace: workspaceId } : {}) };
    await this.db.stripeEvent.upsert({
      where: { id: event.id },
      create: { id: event.id, type: event.type, createdAt: new Date(event.created * 1000), ...handled },
      update: handled,
    });
    this.logger.log({ eventId: event.id, type: event.type, workspaceId }, 'Stripe event handled');
    return workspaceId ? 'handled' : 'ignored';
  }

  private async act(event: Stripe.Event): Promise<string | null> {
    switch (event.type) {
      case 'checkout.session.completed':
        return this.checkoutDone(event.data.object);
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        return this.sync.syncSubscription(event.data.object.id);
      // A smaller plan scheduled for the next billing date, dropped, or started: the subscription is read again.
      case 'subscription_schedule.created':
      case 'subscription_schedule.updated':
      case 'subscription_schedule.released':
      case 'subscription_schedule.canceled':
      case 'subscription_schedule.completed':
        return this.scheduleChanged(event.data.object);
      case 'invoice.paid':
        return this.invoicePaid(event.data.object.id);
      case 'invoice.payment_failed':
        return this.invoiceFailed(event.data.object.id);
      case 'invoice.upcoming':
        return this.upcomingPayment(event.data.object);
      case 'invoice.finalized':
      case 'invoice.payment_action_required':
        return this.syncInvoiceSubscription(event.data.object);
      case 'customer.updated':
        return this.sync.syncCard(event.data.object.id);
      case 'payment_method.attached':
        return this.cardAttached(event.data.object);
      case 'charge.refunded':
      case 'charge.dispute.created':
        // Money moved outside a plan change; staff look at these in Stripe. Logged so the alert is in our logs too.
        this.logger.warn({ eventId: event.id, type: event.type }, 'Refund or dispute: look at it in Stripe');
        return null;
      default:
        return null;
    }
  }

  private async scheduleChanged(schedule: Stripe.SubscriptionSchedule): Promise<string | null> {
    // Once released, the schedule names the subscription it let go of instead.
    const subscription = schedule.subscription ?? schedule.released_subscription;
    const subscriptionId = typeof subscription === 'string' ? subscription : subscription?.id;
    return subscriptionId ? this.sync.syncSubscription(subscriptionId) : null;
  }

  private async checkoutDone(session: Stripe.Checkout.Session): Promise<string | null> {
    if (session.mode === 'subscription' && session.subscription) {
      return this.sync.syncSubscription(idOf(session.subscription));
    }
    if (session.mode === 'setup' && session.setup_intent) return this.sync.useSavedCard(idOf(session.setup_intent));
    return null;
  }

  private async invoicePaid(invoiceId: string): Promise<string | null> {
    const invoice = await this.client().invoices.retrieve(invoiceId, { expand: ['customer'] });
    const workspaceId = await this.syncInvoiceSubscription(invoice);
    const account = await this.sync.accountFor({ workspaceId, customerId: idOf(invoice.customer) });
    if (account) await this.emails.invoicePaid(invoice, account);
    // The same rule as the invoice email: a $0 invoice (a plan change already paid for) is no payment.
    if (account && invoice.total > 0) await this.recordPayment(account, 'payment.paid', invoice, invoice.total);
    return workspaceId;
  }

  private async invoiceFailed(invoiceId: string): Promise<string | null> {
    const invoice = await this.client().invoices.retrieve(invoiceId);
    const workspaceId = await this.syncInvoiceSubscription(invoice);
    const account = await this.sync.accountFor({ workspaceId, customerId: idOf(invoice.customer) });
    // The first failure tells them; Stripe's later retries of the same invoice are the same email, so they send nothing.
    if (account) await this.emails.paymentFailed(invoice, account);
    if (account) await this.recordPayment(account, 'payment.failed', invoice, invoice.amount_due);
    return workspaceId;
  }

  // A few days before a renewal. Everything is read afresh, so a plan changed or cancelled since Stripe made the event
  // decides what is said, or that nothing is: no reminder for a cancelled, unpaid or already renewed plan, or $0.
  private async upcomingPayment(upcoming: Stripe.Invoice): Promise<string | null> {
    const subscriptionId = idOf(upcoming.parent?.subscription_details?.subscription);
    if (!subscriptionId) return null;
    const workspaceId = await this.sync.syncSubscription(subscriptionId);
    const account = await this.sync.accountFor({ workspaceId, customerId: idOf(upcoming.customer) });
    const renews = account?.status === 'active' && !account.cancelAtPeriodEnd;
    if (!account || !renews || (account.periodEnd?.getTime() ?? 0) <= Date.now()) return workspaceId;
    const preview = await this.client()
      .invoices.createPreview({ subscription: subscriptionId })
      .catch(() => null);
    if (!preview || preview.amount_due <= 0) return workspaceId;
    await this.emails.upcomingPayment(preview, account, subscriptionId);
    return workspaceId;
  }

  private async syncInvoiceSubscription(invoice: Stripe.Invoice): Promise<string | null> {
    const subscription = invoice.parent?.subscription_details?.subscription;
    if (subscription) return this.sync.syncSubscription(idOf(subscription));
    const account = await this.sync.accountFor({ customerId: idOf(invoice.customer) });
    return account ? account.workspaceId : null;
  }

  private async cardAttached(method: Stripe.PaymentMethod): Promise<string | null> {
    return method.customer ? this.sync.syncCard(idOf(method.customer)) : null;
  }

  // Each Stripe event is handled once (stripe_events), so each payment or failed try is one line in the audit log.
  private async recordPayment(
    account: BillingAccountDoc,
    action: 'payment.paid' | 'payment.failed',
    invoice: Stripe.Invoice,
    amountMinor: number
  ): Promise<void> {
    await this.audit.record({
      workspaceId: account.workspaceId,
      userId: billingAuthor(account),
      action,
      targetId: invoice.id,
      details: { amountMinor, currency: invoice.currency, number: invoice.number ?? null },
    });
  }

  private client(): StripeClient {
    if (!this.stripe) throw new Error('Billing is off: STRIPE_SECRET_KEY is not set');
    return this.stripe;
  }
}

function idOf(value: string | { id: string }): string;
function idOf(value: string | { id: string } | null | undefined): string | undefined;
function idOf(value: string | { id: string } | null | undefined): string | undefined {
  if (!value) return undefined;
  return typeof value === 'string' ? value : value.id;
}
