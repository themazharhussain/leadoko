import { BillingEventsService } from '@leadoko/application-generic/billing/billing-events.service';
import { STRIPE } from '@leadoko/application-generic/billing/stripe.client';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import Stripe from 'stripe';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { deliverQueuedEmails } from './system-emails.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/billing.md: the trial, paying, changing plan, card and cancelling, all driven the way production is: the app
// asks Stripe, then Stripe's signed webhook brings the result back and the worker stores it. Stripe itself is an
// in-memory fake; the webhook signatures are made and checked with Stripe's own code.

const WEBHOOK_SECRET = 'whsec_test_billing_e2e';
const DAY = 86_400;

type FakeSchedule = {
  id: string;
  status: string;
  subscription: string | null;
  released_subscription: string | null;
  phases: { start_date: number; end_date: number; items: { price: string }[] }[];
};

type FakeSubscription = {
  id: string;
  customer: string;
  status: string;
  metadata: Record<string, string>;
  cancel_at_period_end: boolean;
  cancel_at: number | null;
  default_payment_method: unknown;
  schedule?: string | null;
  latest_invoice?: string | null;
  pending_update?: unknown;
  items: { data: { id: string; price: unknown; current_period_start: number; current_period_end: number }[] };
};

const price = (emails: number, cents: number) => ({
  id: `price_${emails}`,
  lookup_key: `lo_emails_${emails}_monthly`,
  unit_amount: cents,
  currency: 'usd',
  recurring: { interval: 'month' },
  metadata: { emails_per_month: String(emails) },
});
const PRICES = [price(1000, 7900), price(2500, 17900), price(5000, 29900), price(10000, 49900), price(25000, 99900)];
const visa = { id: 'pm_visa', card: { brand: 'visa', last4: '4242', exp_month: 8, exp_year: 2028 } };
const mastercard = { id: 'pm_mc', card: { brand: 'mastercard', last4: '4444', exp_month: 1, exp_year: 2030 } };

/** Just enough of Stripe for billing: what the app asks is recorded, what it reads comes from these maps. */
class FakeStripe {
  readonly webhooks = new Stripe('sk_test_fake').webhooks;
  readonly sessions: Record<string, unknown>[] = [];
  readonly customersMade: Record<string, unknown>[] = [];
  readonly subscriptionsById = new Map<string, FakeSubscription>();
  readonly eventsById = new Map<string, Record<string, unknown>>();
  readonly invoicesById = new Map<string, Record<string, unknown>>();
  defaultCard: unknown = visa;
  readonly schedulesById = new Map<string, FakeSchedule>();
  readonly subscriptionUpdates: Record<string, unknown>[] = [];
  // How the next card charge goes: paid, declined by the bank, or held for the bank's check (3D Secure).
  nextCharge: 'paid' | 'declined' | 'check' = 'paid';
  readonly invoicesPaid: string[] = [];
  previewsMade = 0;

  customers = {
    create: async (params: Record<string, unknown>) => {
      this.customersMade.push(params);
      return { id: `cus_${this.customersMade.length}` };
    },
    retrieve: async (id: string) => ({
      id,
      deleted: false,
      name: 'Anna Billing',
      address: {
        country: 'GB',
        line1: '12 High Street',
        line2: null,
        city: 'London',
        state: null,
        postal_code: 'SW1A 1AA',
      },
      invoice_settings: { default_payment_method: this.defaultCard },
    }),
    update: async (id: string, params: { invoice_settings?: { default_payment_method?: string } }) => {
      if (params.invoice_settings?.default_payment_method === mastercard.id) this.defaultCard = mastercard;
      return { id };
    },
  };

  checkout = {
    sessions: {
      create: async (params: Record<string, unknown>) => {
        this.sessions.push(params);
        return { id: `cs_${this.sessions.length}`, client_secret: `cs_secret_${this.sessions.length}` };
      },
    },
  };

  prices = {
    list: async () => ({ data: [...PRICES, { ...price(1, 100), lookup_key: 'someone_elses' }] }),
    retrieve: async (id: string) => structuredClone(PRICES.find((each) => each.id === id)),
  };

  subscriptions = {
    retrieve: async (id: string, params?: { expand?: string[] }) => {
      const subscription = this.subscriptionsById.get(id);
      if (!subscription) throw new Error(`No subscription ${id}`);
      const copy: Record<string, unknown> = structuredClone(subscription);
      if (params?.expand?.includes('schedule') && subscription.schedule) {
        copy.schedule = structuredClone(this.schedulesById.get(subscription.schedule));
      }
      return copy;
    },
    update: async (id: string, params: Record<string, unknown>) => {
      const subscription = this.subscriptionsById.get(id);
      if (!subscription) throw new Error(`No subscription ${id}`);
      // Stripe refuses to change a subscription a schedule is managing; the app must release it first.
      if (subscription.schedule && (params.items || params.cancel_at_period_end !== undefined)) {
        throw new Error('This subscription is managed by a schedule');
      }
      this.subscriptionUpdates.push(params);
      const items = params.items as { price: string }[] | undefined;
      if (items?.[0] && this.nextCharge !== 'paid') {
        // pending_if_incomplete: the plan stays as it was until the invoice is paid.
        const outcome = this.nextCharge;
        this.nextCharge = 'paid';
        this.invoicesById.set('in_up', unpaidInvoice('in_up', outcome));
        return { ...structuredClone(subscription), pending_update: { expires_at: 0 }, latest_invoice: 'in_up' };
      }
      if (items?.[0]) {
        const next = PRICES.find((each) => each.id === items[0]?.price);
        const item = subscription.items.data[0];
        if (next && item) item.price = next;
      }
      if (typeof params.cancel_at_period_end === 'boolean')
        subscription.cancel_at_period_end = params.cancel_at_period_end;
      if (params.default_payment_method === mastercard.id) subscription.default_payment_method = mastercard;
      return structuredClone(subscription);
    },
  };

  // A schedule holds the plan for this month, then the smaller one from the next billing date.
  subscriptionSchedules = {
    create: async (params: { from_subscription: string }) => {
      const subscription = this.subscriptionsById.get(params.from_subscription);
      const item = subscription?.items.data[0];
      if (!subscription || !item) throw new Error('No subscription');
      const schedule: FakeSchedule = {
        id: `sub_sched_${this.schedulesById.size + 1}`,
        status: 'active',
        subscription: subscription.id,
        released_subscription: null,
        phases: [
          {
            start_date: item.current_period_start,
            end_date: item.current_period_end,
            items: [{ price: (item.price as { id: string }).id }],
          },
        ],
      };
      this.schedulesById.set(schedule.id, schedule);
      subscription.schedule = schedule.id;
      return structuredClone(schedule);
    },
    retrieve: async (id: string) => structuredClone(this.schedulesById.get(id)),
    update: async (
      id: string,
      params: { phases?: { items: { price: string }[]; start_date?: number; end_date?: number }[] }
    ) => {
      const schedule = this.schedulesById.get(id);
      if (!schedule) throw new Error(`No schedule ${id}`);
      if (params.phases) {
        let start = 0;
        schedule.phases = params.phases.map((phase) => {
          const startDate = phase.start_date ?? start;
          const endDate = phase.end_date ?? startDate + 30 * DAY;
          start = endDate;
          return { start_date: startDate, end_date: endDate, items: [{ price: phase.items[0]?.price ?? '' }] };
        });
      }
      return structuredClone(schedule);
    },
    release: async (id: string) => {
      const schedule = this.schedulesById.get(id);
      if (!schedule) throw new Error(`No schedule ${id}`);
      const subscription = this.subscriptionsById.get(schedule.subscription ?? '');
      if (subscription) subscription.schedule = null;
      schedule.status = 'released';
      schedule.released_subscription = schedule.subscription;
      schedule.subscription = null;
      return structuredClone(schedule);
    },
  };

  setupIntents = { retrieve: async (id: string) => ({ id, payment_method: mastercard.id, customer: 'cus_1' }) };

  invoices = {
    retrieve: async (id: string) => structuredClone(this.invoicesById.get(id)),
    // The next invoice as Stripe would make it now: this plan's price plus 20% VAT, due at the period's end.
    createPreview: async (params: { subscription: string }) => {
      this.previewsMade += 1;
      const subscription = this.subscriptionsById.get(params.subscription);
      const item = subscription?.items.data[0];
      const amount = (item?.price as { unit_amount: number } | undefined)?.unit_amount ?? 0;
      return {
        amount_due: Math.round(amount * 1.2),
        currency: 'usd',
        total_taxes: [{ amount: Math.round(amount * 0.2) }],
        next_payment_attempt: item?.current_period_end ?? null,
      };
    },
    pay: async (id: string) => {
      const invoice = this.invoicesById.get(id);
      if (!invoice) throw new Error(`No invoice ${id}`);
      this.invoicesPaid.push(id);
      invoice.status = 'paid';
      return structuredClone(invoice);
    },
    list: async () => ({ data: [...this.invoicesById.values()], has_more: false }),
  };

  events = {
    retrieve: async (id: string) => {
      const event = this.eventsById.get(id);
      if (!event) throw new Error(`No event ${id}`);
      return structuredClone(event);
    },
  };
}

/** An invoice whose card payment was declined, or is waiting on the bank's check. */
function unpaidInvoice(id: string, outcome: 'declined' | 'check') {
  const intent =
    outcome === 'check'
      ? { status: 'requires_action', client_secret: 'pi_check_secret', last_payment_error: null }
      : {
          status: 'requires_payment_method',
          client_secret: 'pi_x',
          last_payment_error: { message: 'Your card has insufficient funds.' },
        };
  return { id, status: 'open', payments: { data: [{ payment: { payment_intent: intent } }] } };
}

const stripe = new FakeStripe();
let api: TestApi;
let anna: Client;
let mia: Client;
let annaWorkspace: string;
let periodStart: number;
let eventCount = 0;

beforeAll(async () => {
  Object.assign(process.env, {
    STRIPE_SECRET_KEY: 'sk_test_fake',
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    STRIPE_PUBLIC_KEY: 'pk_test_fake',
  });
  api = await startTestApi([{ provide: STRIPE, useValue: stripe }]);
  anna = await signIn(api, 'anna.billing@example.com', 'Anna Billing');
  annaWorkspace = (await anna.get('/workspaces/current')).json.id;
  mia = await signIn(api, 'mia.billing@example.com', 'Mia Billing');
  const miaId = (await mia.get('/me')).json.user.userId;
  await testDb(api).member.create({ data: { workspaceId: annaWorkspace, userId: miaId, role: 'member' } });
});

afterAll(async () => {
  await api?.app.close();
});

const annaHeaders = () => ({ 'x-workspace-id': annaWorkspace });

/** Stripe sends one event: stored where events.retrieve finds it, then posted, signed, to our webhook. */
async function webhook(type: string, object: Record<string, unknown>, id = `evt_${++eventCount}`) {
  const event = { id, object: 'event', type, created: Math.floor(Date.now() / 1000), data: { object } };
  stripe.eventsById.set(id, event);
  const payload = JSON.stringify(event);
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
  const reply = await api.app.inject({
    method: 'POST',
    url: '/api/v1/webhooks/stripe',
    headers: { 'content-type': 'application/json', 'stripe-signature': signature },
    payload,
  });
  return { id, status: reply.statusCode };
}

/** Does what the engine's billing worker does with every queued event. */
async function handleQueuedEvents(): Promise<string[]> {
  const queue = api.app.get<Queue>(getQueueToken(QUEUES.BILLING_EVENT));
  const events = api.app.get(BillingEventsService);
  const outcomes: string[] = [];
  for (const job of await queue.getJobs(['waiting', 'delayed', 'prioritized'])) {
    outcomes.push(await events.handle(job.data));
    await job.remove();
  }
  return outcomes;
}

const view = async () => (await anna.get('/billing', annaHeaders())).json;

describe('the free trial', () => {
  it('starts with 100 emails and 14 days, no plan and no card', async () => {
    const billing = await view();
    expect(billing).toMatchObject({ state: 'trial', plan: null, card: null, publishableKey: 'pk_test_fake' });
    expect(billing.trial.emails).toBe(100);
    expect(billing.usage).toMatchObject({ used: 0, allowance: 100, canSend: true });
    const days = (Date.parse(billing.trial.endsAt) - Date.now()) / (DAY * 1000);
    expect(days).toBeGreaterThan(13.9);
    expect(days).toBeLessThanOrEqual(14);
  });

  it('lists only our five plans, smallest first', async () => {
    const plans = (await anna.get('/billing/plans', annaHeaders())).json;
    expect(plans.map((plan: { emailsPerMonth: number }) => plan.emailsPerMonth)).toEqual([
      1000, 2500, 5000, 10000, 25000,
    ]);
    expect(plans[0]).toMatchObject({ lookupKey: 'lo_emails_1000_monthly', amountMinor: 7900, currency: 'usd' });
  });
});

describe('paying for a plan', () => {
  it('lets only an owner start paying, for a plan on sale', async () => {
    expect((await mia.post('/billing/checkout', { lookupKey: 'lo_emails_1000_monthly' }, annaHeaders())).status).toBe(
      403
    );
    expect((await anna.post('/billing/checkout', { lookupKey: 'lo_emails_7_monthly' }, annaHeaders())).status).toBe(
      404
    );
  });

  it('makes one customer and a payment session for our own form, naming the workspace', async () => {
    const reply = await anna.post('/billing/checkout', { lookupKey: 'lo_emails_1000_monthly' }, annaHeaders());
    expect(reply.json).toEqual({ clientSecret: expect.stringMatching(/^cs_secret_/) });
    const session = stripe.sessions.at(-1);
    expect(session).toMatchObject({
      ui_mode: 'elements',
      mode: 'subscription',
      customer: 'cus_1',
      line_items: [{ price: 'price_1000', quantity: 1 }],
      subscription_data: { metadata: { workspaceId: annaWorkspace } },
      automatic_tax: { enabled: true },
      allowed_payment_method_types: ['card'],
    });
    expect(stripe.customersMade).toEqual([
      expect.objectContaining({ email: 'anna.billing@example.com', metadata: { workspaceId: annaWorkspace } }),
    ]);
    // The plan only starts once Stripe says it was paid.
    expect((await view()).state).toBe('trial');
  });

  it('refuses a webhook without Stripe’s signature, and stores nothing', async () => {
    const reply = await api.app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/stripe',
      headers: { 'content-type': 'application/json', 'stripe-signature': 't=1,v1=forged' },
      payload: JSON.stringify({ id: 'evt_forged', type: 'checkout.session.completed', data: { object: {} } }),
    });
    expect(reply.statusCode).toBe(400);
    expect(await handleQueuedEvents()).toEqual([]);
  });

  it('starts the plan when Stripe’s webhook says it was paid, with the month’s emails from that day', async () => {
    periodStart = Math.floor(Date.now() / 1000) - 60;
    stripe.subscriptionsById.set('sub_1', {
      id: 'sub_1',
      customer: 'cus_1',
      status: 'active',
      metadata: { workspaceId: annaWorkspace },
      cancel_at_period_end: false,
      cancel_at: null,
      default_payment_method: visa,
      items: {
        data: [
          {
            id: 'si_1',
            price: PRICES[0],
            current_period_start: periodStart,
            current_period_end: periodStart + 30 * DAY,
          },
        ],
      },
    });
    const session = { id: 'cs_1', mode: 'subscription', subscription: 'sub_1' };
    const done = await webhook('checkout.session.completed', session);
    expect(done.status).toBe(200);
    // Stripe sends the same event again: answered, but queued and handled once.
    expect((await webhook('checkout.session.completed', session, done.id)).status).toBe(200);
    expect(await handleQueuedEvents()).toEqual(['handled']);

    const billing = await view();
    expect(billing).toMatchObject({
      state: 'active',
      plan: { lookupKey: 'lo_emails_1000_monthly', emailsPerMonth: 1000, amountMinor: 7900 },
      card: { brand: 'Visa', last4: '4242' },
      cancelAtPeriodEnd: false,
    });
    expect(billing.usage).toMatchObject({ allowance: 1000, used: 0, canSend: true });
    expect(Date.parse(billing.renewsAt)).toBe((periodStart + 30 * DAY) * 1000);
    // Paying again while on a plan is refused: plans are changed, not bought twice.
    expect(
      (await anna.post('/billing/checkout', { lookupKey: 'lo_emails_1000_monthly' }, annaHeaders())).json.code
    ).toBe('BILLING_ALREADY_SUBSCRIBED');
  });

  it('emails the invoice once when it is paid, however often Stripe says so', async () => {
    stripe.invoicesById.set('in_1', {
      id: 'in_1',
      number: 'LK-0001',
      customer: { id: 'cus_1', name: 'Anna Billing', deleted: false },
      customer_name: 'Anna Billing',
      customer_address: { line1: '1 High Street', city: 'London', postal_code: 'W1 1AA' },
      customer_tax_ids: [],
      created: periodStart,
      period_start: periodStart,
      period_end: periodStart + 30 * DAY,
      currency: 'usd',
      subtotal: 7900,
      total: 9480,
      total_taxes: [{ amount: 1580 }],
      amount_due: 9480,
      invoice_pdf: 'https://pay.stripe.com/invoice/in_1/pdf',
      status: 'paid',
      parent: { subscription_details: { subscription: 'sub_1' } },
      lines: {
        data: [
          {
            description: '1,000 emails a month',
            amount: 7900,
            period: { start: periodStart, end: periodStart + 30 * DAY },
          },
        ],
      },
    });
    const paid = await webhook('invoice.paid', { id: 'in_1' });
    await webhook('invoice.paid', { id: 'in_1' });
    await handleQueuedEvents();
    await deliverQueuedEmails(api.app, api.mailer);
    const invoices = api.mailer.sentTo('anna.billing@example.com').filter((email) => email.subject.includes('invoice'));
    expect(invoices).toHaveLength(1);
    expect(invoices[0]?.subject).toBe('Your Leadoko invoice LK-0001');
    expect(invoices[0]?.text).toContain('$94.80');
    expect(paid.status).toBe(200);
    // The invoices page reads them from Stripe.
    const list = (await anna.get('/billing/invoices', annaHeaders())).json;
    expect(list.items[0]).toMatchObject({
      number: 'LK-0001',
      totalMinor: 9480,
      pdfUrl: 'https://pay.stripe.com/invoice/in_1/pdf',
    });
    expect((await mia.get('/billing/invoices', annaHeaders())).status).toBe(403);
  });
});

describe('changing plan', () => {
  it('asks Stripe to charge now for a bigger plan, and adds its extra emails when the webhook arrives, once', async () => {
    expect((await anna.post('/billing/plan', { lookupKey: 'lo_emails_1000_monthly' }, annaHeaders())).json.code).toBe(
      'BILLING_SAME_PLAN'
    );
    expect((await anna.post('/billing/plan', { lookupKey: 'lo_emails_2500_monthly' }, annaHeaders())).json).toEqual({
      ok: true,
    });
    await webhook('customer.subscription.updated', { id: 'sub_1' });
    await webhook('invoice.finalized', { id: 'in_1', parent: { subscription_details: { subscription: 'sub_1' } } });
    expect(await handleQueuedEvents()).toEqual(['handled', 'handled']);
    const billing = await view();
    expect(billing.plan).toMatchObject({ lookupKey: 'lo_emails_2500_monthly', emailsPerMonth: 2500 });
    expect(billing.usage.allowance).toBe(2500);
  });

  it('keeps the plan paid for this month and moves to a smaller one at the next billing date', async () => {
    const charges = stripe.subscriptionUpdates.length;
    expect((await anna.post('/billing/plan', { lookupKey: 'lo_emails_1000_monthly' }, annaHeaders())).json).toEqual({
      ok: true,
    });
    // Nothing is charged or changed now: Stripe holds the smaller plan in a schedule for the next billing date.
    expect(stripe.subscriptionUpdates.length).toBe(charges);
    expect(stripe.subscriptionsById.get('sub_1')?.items.data[0]?.price).toMatchObject({ id: 'price_2500' });
    await webhook('subscription_schedule.updated', { id: 'sub_sched_1', subscription: 'sub_1' });
    await handleQueuedEvents();
    const billing = await view();
    expect(billing.plan).toMatchObject({ lookupKey: 'lo_emails_2500_monthly', emailsPerMonth: 2500 });
    expect(billing.nextPlan).toMatchObject({ lookupKey: 'lo_emails_1000_monthly', emailsPerMonth: 1000 });
    expect(Date.parse(billing.nextPlan.startsAt)).toBe(Date.parse(billing.renewsAt));
    expect(billing.usage.allowance).toBe(2500);
  });

  it('keeps the plan when asked, dropping the waiting smaller one, at no charge', async () => {
    const charges = stripe.subscriptionUpdates.length;
    expect((await anna.post('/billing/resume', {}, annaHeaders())).status).toBe(201);
    await webhook('subscription_schedule.released', {
      id: 'sub_sched_1',
      subscription: null,
      released_subscription: 'sub_1',
    });
    await handleQueuedEvents();
    const billing = await view();
    expect(billing.nextPlan).toBeNull();
    expect(billing.plan.lookupKey).toBe('lo_emails_2500_monthly');
    expect(billing.usage.allowance).toBe(2500);
    expect(stripe.subscriptionUpdates.length).toBe(charges);
  });

  it('drops a waiting smaller plan when a bigger one is chosen, and charges only the difference', async () => {
    await anna.post('/billing/plan', { lookupKey: 'lo_emails_1000_monthly' }, annaHeaders());
    await webhook('subscription_schedule.created', { id: 'sub_sched_2', subscription: 'sub_1' });
    await handleQueuedEvents();
    expect((await view()).nextPlan.lookupKey).toBe('lo_emails_1000_monthly');
    // Choosing the plan they are on also keeps it.
    await anna.post('/billing/plan', { lookupKey: 'lo_emails_2500_monthly' }, annaHeaders());
    expect(stripe.subscriptionsById.get('sub_1')?.schedule).toBeNull();
    await anna.post('/billing/plan', { lookupKey: 'lo_emails_1000_monthly' }, annaHeaders());
    expect((await anna.post('/billing/plan', { lookupKey: 'lo_emails_5000_monthly' }, annaHeaders())).json).toEqual({
      ok: true,
    });
    expect(stripe.subscriptionsById.get('sub_1')?.schedule).toBeNull();
    expect(stripe.subscriptionUpdates.at(-1)).toMatchObject({ proration_behavior: 'always_invoice' });
    await webhook('customer.subscription.updated', { id: 'sub_1' });
    await handleQueuedEvents();
    const billing = await view();
    expect(billing.nextPlan).toBeNull();
    expect(billing.plan.emailsPerMonth).toBe(5000);
    // 2,500 paid for this month, plus the 2,500 more the bigger plan adds now.
    expect(billing.usage.allowance).toBe(5000);
  });

  it('says at once when the card is declined for a bigger plan, and changes nothing', async () => {
    stripe.nextCharge = 'declined';
    const reply = await anna.post('/billing/plan', { lookupKey: 'lo_emails_10000_monthly' }, annaHeaders());
    expect(reply.status).toBe(402);
    expect(reply.json).toMatchObject({ code: 'BILLING_CARD_DECLINED' });
    expect(reply.json.message).toContain('insufficient funds');
    expect(stripe.subscriptionsById.get('sub_1')?.items.data[0]?.price).toMatchObject({ id: 'price_5000' });
    expect((await view()).usage.allowance).toBe(5000);
  });

  it('hands the app the bank’s check when the card needs one', async () => {
    stripe.nextCharge = 'check';
    const reply = await anna.post('/billing/plan', { lookupKey: 'lo_emails_10000_monthly' }, annaHeaders());
    expect(reply.json).toEqual({ ok: true, cardCheckSecret: 'pi_check_secret' });
    expect(stripe.subscriptionsById.get('sub_1')?.items.data[0]?.price).toMatchObject({ id: 'price_5000' });
  });
});

describe('card, failed payments and cancelling', () => {
  it('saves a new card through the card form and shows it once Stripe confirms', async () => {
    // The address Stripe has comes back, so the card form needn't ask for a country again.
    expect((await anna.post('/billing/card', {}, annaHeaders())).json).toEqual({
      clientSecret: expect.stringMatching(/^cs_secret_/),
      billingAddress: {
        name: 'Anna Billing',
        country: 'GB',
        line1: '12 High Street',
        line2: '',
        city: 'London',
        state: '',
        postalCode: 'SW1A 1AA',
      },
    });
    expect(stripe.sessions.at(-1)).toMatchObject({ ui_mode: 'elements', mode: 'setup', customer: 'cus_1' });
    await webhook('checkout.session.completed', { id: 'cs_card', mode: 'setup', setup_intent: 'seti_1' });
    await handleQueuedEvents();
    expect((await view()).card).toMatchObject({ brand: 'Mastercard', last4: '4444', expYear: 2030 });
  });

  it('emails a failed payment once and keeps sending while Stripe retries; stops once it is unpaid', async () => {
    stripe.invoicesById.set('in_2', {
      ...structuredClone(stripe.invoicesById.get('in_1')),
      id: 'in_2',
      number: 'LK-0002',
      status: 'open',
      next_payment_attempt: periodStart + 33 * DAY,
    });
    const subscription = stripe.subscriptionsById.get('sub_1');
    if (subscription) subscription.status = 'past_due';
    await webhook('invoice.payment_failed', { id: 'in_2' });
    await webhook('invoice.payment_failed', { id: 'in_2' });
    await handleQueuedEvents();
    await deliverQueuedEmails(api.app, api.mailer);
    const failed = api.mailer
      .sentTo('anna.billing@example.com')
      .filter((email) => email.subject.startsWith('Action needed'));
    expect(failed).toHaveLength(1);
    expect(await view()).toMatchObject({ state: 'payment_due', owing: true, usage: { canSend: true } });

    // "Pay now" charges the unpaid invoice at once; only an owner can, and only while something is owed.
    if (subscription) subscription.latest_invoice = 'in_2';
    expect((await mia.post('/billing/pay', {}, annaHeaders())).status).toBe(403);
    expect((await anna.post('/billing/pay', {}, annaHeaders())).json).toEqual({ ok: true });
    expect(stripe.invoicesPaid).toEqual(['in_2']);
    expect((await anna.post('/billing/pay', {}, annaHeaders())).json.code).toBe('BILLING_NOTHING_DUE');
    const due = stripe.invoicesById.get('in_2');
    if (due) due.status = 'open';

    if (subscription) subscription.status = 'unpaid';
    await webhook('customer.subscription.updated', { id: 'sub_1' });
    await handleQueuedEvents();
    const stopped = await view();
    expect(stopped.state).toBe('stopped');
    expect(stopped.usage.canSend).toBe(false);
    const balance = (await anna.get('/credits', annaHeaders())).json;
    expect(balance.remaining).toBe(0);
    if (subscription) subscription.status = 'active';
    await webhook('customer.subscription.updated', { id: 'sub_1' });
    await handleQueuedEvents();
  });

  it('reminds the owners of the next payment once a renewal, with its amount and date, and never after a cancel', async () => {
    const upcoming = {
      object: 'invoice',
      customer: 'cus_1',
      parent: { subscription_details: { subscription: 'sub_1' } },
    };
    const reminders = () =>
      api.mailer.sentTo('anna.billing@example.com').filter((email) => email.subject.startsWith('Your next Leadoko'));
    await webhook('invoice.upcoming', upcoming);
    await webhook('invoice.upcoming', upcoming);
    await handleQueuedEvents();
    await deliverQueuedEmails(api.app, api.mailer);
    const sent = reminders();
    expect(sent).toHaveLength(1);
    // The 5,000 plan: $299 plus 20% tax.
    expect(sent[0]?.subject).toMatch(/^Your next Leadoko payment: \$358\.80 on \w+ \d{1,2}, \d{4}$/);
    expect(sent[0]?.text).toContain('5,000 emails a month');
    expect(sent[0]?.text).toContain('Mastercard ending 4444');
    // Only owners are told; Mia is a member.
    expect(
      api.mailer.sentTo('mia.billing@example.com').filter((email) => email.subject.startsWith('Your next'))
    ).toEqual([]);

    // Cancelled: no reminder at all, and Stripe is not even asked for the amount.
    const subscription = stripe.subscriptionsById.get('sub_1');
    if (subscription) subscription.cancel_at_period_end = true;
    const previews = stripe.previewsMade;
    await webhook('invoice.upcoming', upcoming);
    await handleQueuedEvents();
    await deliverQueuedEmails(api.app, api.mailer);
    expect(stripe.previewsMade).toBe(previews);
    expect(reminders()).toHaveLength(1);
    if (subscription) subscription.cancel_at_period_end = false;
    await webhook('customer.subscription.updated', { id: 'sub_1' });
    await handleQueuedEvents();
  });

  it('cancels at the end of the paid month, and can take it back', async () => {
    expect((await mia.post('/billing/cancel', {}, annaHeaders())).status).toBe(403);
    await anna.post('/billing/cancel', {}, annaHeaders());
    await webhook('customer.subscription.updated', { id: 'sub_1' });
    await handleQueuedEvents();
    expect(await view()).toMatchObject({ state: 'active', cancelAtPeriodEnd: true, usage: { canSend: true } });

    await anna.post('/billing/resume', {}, annaHeaders());
    await webhook('customer.subscription.updated', { id: 'sub_1' });
    await handleQueuedEvents();
    expect((await view()).cancelAtPeriodEnd).toBe(false);
  });

  it('writes every plan change and payment to the audit log once, by the owner who asked for it', async () => {
    const entries = await testDb(api).auditEntry.findMany({
      where: {
        workspaceId: annaWorkspace,
        OR: [
          { action: { startsWith: 'plan.' } },
          { action: { startsWith: 'payment.' } },
          { action: { startsWith: 'card.' } },
        ],
      },
      orderBy: { at: 'asc' },
    });
    const actions = entries.map((entry) => entry.action);
    for (const action of [
      'plan.started',
      'plan.changed',
      'plan.downgrade_scheduled',
      'plan.cancelled',
      'plan.resumed',
    ]) {
      expect(actions).toContain(action);
    }
    expect(actions).toContain('payment.paid');
    expect(actions).toContain('payment.failed');
    // Two webhooks for the same change: the second finds nothing new to log.
    expect(actions.filter((action) => action === 'plan.started')).toHaveLength(1);
    // Anna pressed Cancel just before Stripe confirmed it, so it is hers, not Stripe's.
    const annaId = (await anna.get('/me')).json.user.userId;
    expect(entries.find((entry) => entry.action === 'plan.cancelled')?.userId).toBe(annaId);
  });
});

describe('when the trial is over', () => {
  it('stops sending and asks for a plan', async () => {
    const ben = await signIn(api, 'ben.billing@example.com', 'Ben Billing');
    const benWorkspace = (await ben.get('/workspaces/current')).json.id;
    await ben.get('/billing', { 'x-workspace-id': benWorkspace });
    await testDb(api).billingAccount.updateMany({
      where: { workspaceId: benWorkspace },
      data: { trialEndsAt: new Date(Date.now() - 1000) },
    });
    const billing = (await ben.get('/billing', { 'x-workspace-id': benWorkspace })).json;
    expect(billing).toMatchObject({ state: 'trial_ended', usage: { canSend: false } });
    expect(
      (await ben.post('/billing/plan', { lookupKey: 'lo_emails_1000_monthly' }, { 'x-workspace-id': benWorkspace }))
        .json.code
    ).toBe('BILLING_NO_PLAN');
  });
});
