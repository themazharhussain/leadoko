// Every email we send our own users: its subject, the preview line inboxes show beside it, and the values its
// template (emails/<name>.hbs) fills in. Subjects and previews use the same {{values}} as the template.
// Every value is plain text, already written for people ("$94.80", "4 November 2026"); the template escapes it.

export const EMAIL_SUBJECTS = {
  'account/welcome': {
    subject: "Welcome to Leadoko. Let's set up your first campaign.",
    preview: 'Four quick steps and your first campaign is sending.',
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
  'mailbox/ready': {
    subject: '{{mailbox_email}} is ready to send',
    preview: 'It starts with a few campaign emails a day and builds up.',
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
  'account/welcome': { first_name: string };
  // existing_account: they tried to sign up, and `email` already has an account.
  'account/sign-in-link': Reason & { url: string; minutes: number; existing_account?: boolean; email?: string };
  'account/invite': Reason & {
    workspace_name: string;
    invited_by: string;
    button_label: string;
    url: string;
    minutes: number;
  };
  'mailbox/ready': { mailbox_email: string };
  'mailbox/health': Reason & { title: string; inbox: string; change: string; advice?: string };
  'updates/widen-brief': Reason & { brief_text: string; companies_left: string; brief_url: string };
  'updates/weekly-report': WeeklyReportValues;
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
  // Shows "Turn off weekly reports" in the footer.
  preferences_url: string;
};
