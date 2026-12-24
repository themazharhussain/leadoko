// Every email we send our own users: its subject, the preview line inboxes show beside it, and the values its
// template (emails/<name>.hbs) fills in. Subjects and previews use the same {{values}} as the template.
// Every value is plain text, already written for people ("£94.80", "4 November 2026"); the template escapes it.

export const EMAIL_SUBJECTS = {
  'account/welcome': {
    subject: "Welcome to Leadoko. Let's get your kite up.",
    preview: 'Four quick steps and your first campaign is flying.',
  },
  // Also sent when someone tries to sign up with an address that already has an account (existing_account).
  'account/sign-in-link': {
    subject: '{{#if existing_account}}You already have a Leadoko account{{else}}Your Leadoko sign-in link{{/if}}',
    preview:
      '{{#if existing_account}}You already have a Leadoko account. Sign in with the link inside; it expires in {{minutes}} minutes.{{else}}Sign in to Leadoko. The link works once and expires in {{minutes}} minutes.{{/if}}',
  },
  'account/invite': {
    subject: '{{invited_by}} added you to {{workspace_name}} on Leadoko',
    preview: '{{invited_by}} added you to {{workspace_name}}. Open the link to get started.',
  },
  'mailbox/warming': {
    subject: '{{mailbox_email}} is warming up',
    preview: "We're building its reputation so your emails land in inboxes.",
  },
  'mailbox/ready': {
    subject: '{{mailbox_email}} is ready to fly',
    preview: 'Warm up done. It can now send about 20 campaign emails a day.',
  },
  'mailbox/health': {
    subject: '{{title}}',
    preview: '{{change}}',
  },
  'updates/widen-brief': {
    subject: 'Your brief is running low on new companies',
    preview: 'About {{companies_left}} left. Widen your brief?',
  },
  'updates/weekly-report': {
    subject: 'Your week on Leadoko: {{replies}} people replied',
    preview: '{{sent}} sent, {{replies}} replies, {{waiting}} waiting for you.',
  },
  'payment/failed': {
    subject: "Action needed: your Leadoko payment didn't go through",
    preview: 'Pay by {{suspend_date}} to keep your campaigns flying.',
  },
  // A few days before each renewal (Stripe's invoice.upcoming), once per renewal; never for a cancelled plan.
  'payment/upcoming': {
    subject: 'Your next Leadoko payment: {{amount}} on {{payment_date}}',
    preview: 'Your {{plan_name}} plan renews on {{payment_date}}. Nothing you need to do.',
  },
  'payment/invoice': {
    subject: 'Your Leadoko invoice {{invoice_number}}',
    preview: '{{total}} paid for {{billing_period}}. Thanks.',
  },
  'account/terms-updated': {
    subject: "We've updated our terms",
    preview: 'A few changes, in plain English. They take effect on {{effective_date}}.',
  },
} as const;

export type EmailName = keyof typeof EMAIL_SUBJECTS;

// The footer's "You received this because…" line; a template without one says they have a Leadoko account.
type Reason = { reason: string };

/** What each email needs. The links every email has (app, terms, dashboard…) are added by render-email.ts. */
export type EmailValues = {
  'account/welcome': { first_name: string; free_emails?: string };
  // existing_account: they tried to sign up, and `email` already has an account.
  'account/sign-in-link': Reason & { url: string; minutes: number; existing_account?: boolean; email?: string };
  'account/invite': Reason & {
    workspace_name: string;
    invited_by: string;
    button_label: string;
    url: string;
    minutes: number;
  };
  'mailbox/warming': { mailbox_email: string; warmup_start_date: string; warmup_ready_date: string };
  'mailbox/ready': { mailbox_email: string; health_score: string; inbox_rate: string };
  'mailbox/health': Reason & { title: string; inbox: string; change: string; advice?: string };
  'updates/widen-brief': Reason & { brief_text: string; companies_left: string; brief_url: string };
  'updates/weekly-report': WeeklyReportValues;
  'payment/failed': {
    first_name: string;
    plan_name: string;
    amount_due: string;
    card_brand: string;
    card_last4: string;
    attempt_date: string;
    retry_date: string;
    suspend_date: string;
  };
  'payment/upcoming': {
    first_name: string;
    // "10,000 emails a month": the plan the payment is for, a smaller one if it starts that day.
    plan_name: string;
    // With VAT when there is any: "£94.80".
    amount: string;
    vat_included: boolean;
    // "Visa ending 4242", or "saved card".
    card: string;
    payment_date: string;
  };
  'payment/invoice': {
    first_name: string;
    invoice_number: string;
    invoice_date: string;
    billing_period: string;
    card_brand: string;
    card_last4: string;
    billing_name: string;
    billing_company: string;
    billing_address: string;
    billing_vat_number: string;
    line_items: { description: string; detail: string; amount: string }[];
    subtotal: string;
    // False while Leadoko is not VAT registered (Stripe charged none): the VAT row is left out.
    vat_charged: boolean;
    vat_rate: string;
    vat_amount: string;
    total: string;
    next_amount: string;
    next_billing_date: string;
    invoice_pdf_url: string;
  };
  'account/terms-updated': {
    first_name: string;
    effective_date: string;
    changes: { title: string; summary: string }[];
    terms_changes_url: string;
  };
};

export type WeeklyReportValues = {
  first_name: string;
  week_start: string;
  week_end: string;
  sent: string;
  sent_change: string;
  delivered: string;
  delivered_rate: string;
  opened: string;
  open_rate: string;
  replies: string;
  reply_rate: string;
  waiting: string;
  bounced: string;
  bounce_rate: string;
  unsubscribed: string;
  out_of_office: string;
  // Empty lists are left out of the email ({{#if}} sees an empty array as false).
  interested_people: { name: string; company: string; snippet: string; reply_url: string }[];
  campaigns: { name: string; sent: string; replies: string; waiting: string }[];
  emails_used: string;
  emails_allowance: string;
  usage_percent: string;
  usage_reset_date: string;
  // Shows "Turn off weekly reports" in the footer.
  preferences_url: string;
};
