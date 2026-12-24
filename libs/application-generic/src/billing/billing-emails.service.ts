import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Stripe from 'stripe';
import { AdminLookups } from '../admin/admin-lookups.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { EmailOutbox } from '../notify/email-outbox.js';
import { displayNameOrFallback } from '../text/display-name.js';
import type { BillingAccountDoc } from './billing-sync.service.js';

// The billing emails, queued for the workspace's owners from Stripe's invoice events: "invoice" when one is paid,
// "payment failed" when one is not, and "your next payment" a few days before a renewal. The invoice id is part of each key, so an invoice's email goes once, however
// often Stripe sends its event or retries the card.

const DAY_MS = 86_400_000;
// Stripe's Smart Retries try for 2 weeks; after the last one the subscription is unpaid and sending stops.
const RETRY_WINDOW_DAYS = 14;
const DATE_WORDS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' };

@Injectable()
export class BillingEmailsService {
  private readonly logger = new Logger(BillingEmailsService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly lookups: AdminLookups,
    private readonly outbox: EmailOutbox,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  async invoicePaid(invoice: Stripe.Invoice, account: BillingAccountDoc): Promise<void> {
    if (!invoice.id || invoice.total === 0) return;
    const tax = invoice.total_taxes?.[0];
    const customer =
      typeof invoice.customer === 'object' && invoice.customer && !invoice.customer.deleted ? invoice.customer : null;
    const invoiceId = invoice.id;
    await this.tellOwners(account, invoiceId, (owner) =>
      this.outbox.queueEmail(
        'payment/invoice',
        owner.email,
        {
          first_name: owner.firstName,
          invoice_number: invoice.number ?? invoice.id,
          invoice_date: dateWords(invoice.created),
          billing_period: periodWords(invoice),
          card_brand: account.card?.brand ?? 'Card',
          card_last4: account.card?.last4 ?? '',
          billing_name: invoice.customer_name ?? customer?.name ?? '',
          billing_company: '',
          billing_address: addressWords(invoice.customer_address),
          billing_vat_number: invoice.customer_tax_ids?.[0]?.value ?? '',
          line_items: invoice.lines.data.map((line) => ({
            description: line.description ?? 'Leadoko',
            detail: `${dateWords(line.period.start)} to ${dateWords(line.period.end)}`,
            amount: money(line.amount, invoice.currency),
          })),
          subtotal: money(invoice.subtotal, invoice.currency),
          vat_charged: (tax?.amount ?? 0) > 0,
          vat_rate: tax ? String(Math.round((tax.amount / Math.max(1, invoice.subtotal)) * 100)) : '0',
          vat_amount: money(tax?.amount ?? 0, invoice.currency),
          total: money(invoice.total, invoice.currency),
          next_amount: account.amountMinor ? money(withVat(account.amountMinor, invoice), invoice.currency) : '',
          next_billing_date: account.periodEnd ? dateWords(account.periodEnd.getTime() / 1000) : '',
          invoice_pdf_url: invoice.invoice_pdf ?? invoice.hosted_invoice_url ?? this.config.CUSTOMER_URL,
        },
        [invoiceId, owner.userId]
      )
    );
  }

  async paymentFailed(invoice: Stripe.Invoice, account: BillingAccountDoc, now = new Date()): Promise<void> {
    if (!invoice.id) return;
    const retryAt = invoice.next_payment_attempt;
    const invoiceId = invoice.id;
    await this.tellOwners(account, invoiceId, (owner) =>
      this.outbox.queueEmail(
        'payment/failed',
        owner.email,
        {
          first_name: owner.firstName,
          plan_name: account.emailsPerMonth
            ? `${account.emailsPerMonth.toLocaleString('en-GB')} emails a month`
            : 'Leadoko',
          amount_due: money(invoice.amount_due, invoice.currency),
          card_brand: account.card?.brand ?? 'card',
          card_last4: account.card?.last4 ?? '',
          attempt_date: dateWords(now.getTime() / 1000),
          retry_date: retryAt ? dateWords(retryAt) : 'soon',
          suspend_date: dateWords(now.getTime() / 1000 + RETRY_WINDOW_DAYS * (DAY_MS / 1000)),
        },
        [invoiceId, owner.userId]
      )
    );
  }

  /**
   * "Your next payment is on 4 December", a few days before a renewal. `preview` is the next invoice as Stripe would make
   * it now (a waiting smaller plan and VAT included). Once per renewal and owner, however often Stripe says so.
   */
  async upcomingPayment(preview: Stripe.Invoice, account: BillingAccountDoc, subscriptionId: string): Promise<void> {
    if (!account.periodEnd) return;
    const paymentAt = preview.next_payment_attempt ?? Math.floor(account.periodEnd.getTime() / 1000);
    const renewalDay = account.periodEnd.toISOString().slice(0, 10);
    const emails = account.nextPlan?.emailsPerMonth ?? account.emailsPerMonth;
    const tax = (preview.total_taxes ?? []).reduce((sum, each) => sum + each.amount, 0);
    const key = `${subscriptionId}|${renewalDay}`;
    await this.tellOwners(account, key, (owner) =>
      this.outbox.queueEmail(
        'payment/upcoming',
        owner.email,
        {
          first_name: owner.firstName,
          plan_name: emails ? `${emails.toLocaleString('en-GB')} emails a month` : 'Leadoko',
          amount: money(preview.amount_due, preview.currency),
          vat_included: tax > 0,
          card: account.card ? `${account.card.brand} ending ${account.card.last4}` : 'saved card',
          payment_date: dateWords(paymentAt),
        },
        [subscriptionId, renewalDay, owner.userId]
      )
    );
  }

  private async tellOwners(
    account: BillingAccountDoc,
    // The invoice, or for a reminder the renewal; only for the log.
    invoiceId: string,
    queueFor: (owner: { userId: string; email: string; firstName: string }) => Promise<void>
  ): Promise<void> {
    const owners = await this.db.member.findMany({
      where: { workspaceId: account.workspaceId, role: 'owner' },
      select: { userId: true },
    });
    const users = await this.lookups.usersById(owners.map((owner) => owner.userId));
    for (const [userId, user] of users) {
      const firstName = displayNameOrFallback(user.name.split(' ')[0], 'person', 'there');
      await queueFor({ userId, email: user.email, firstName });
    }
    this.logger.log({ workspaceId: account.workspaceId, invoiceId, owners: users.size }, 'Billing email queued');
  }
}

function dateWords(seconds: number): string {
  return new Date(seconds * 1000).toLocaleDateString('en-GB', DATE_WORDS);
}

function money(minor: number, currency: string): string {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: currency.toUpperCase() }).format(minor / 100);
}

// The next bill at the same tax as this one: the plan's price plus this invoice's share of tax.
function withVat(amountMinor: number, invoice: Stripe.Invoice): number {
  const tax = invoice.total_taxes?.[0]?.amount ?? 0;
  return invoice.subtotal > 0 ? Math.round(amountMinor * (1 + tax / invoice.subtotal)) : amountMinor;
}

function addressWords(address: Stripe.Address | null | undefined): string {
  if (!address) return '';
  return [address.line1, address.line2, address.city, address.postal_code].filter(Boolean).join(', ');
}

/**
 * The months an invoice pays for, from its lines. Not invoice.period_start/end: on an upgrade those are both the moment
 * of the change, and on a renewal they are the month just ended.
 */
function periodWords(invoice: Stripe.Invoice): string {
  const lines = invoice.lines.data;
  if (!lines.length) return `${dateWords(invoice.period_start)} to ${dateWords(invoice.period_end)}`;
  const start = Math.min(...lines.map((line) => line.period.start));
  const end = Math.max(...lines.map((line) => line.period.end));
  return `${dateWords(start)} to ${dateWords(end)}`;
}
