import Handlebars from 'handlebars';
import { describe, expect, it } from 'vitest';
import { EMAIL_SUBJECTS, type EmailName, type EmailValues } from './email-subjects.js';
import { htmlToText, renderEmail } from './render-email.js';

const context = { webUrl: 'https://example.com', customerUrl: 'https://example.com' };
const url = 'https://api.example.com/api/v1/auth/magic-link/verify?token=abc&callbackURL=x';
const reason = 'You received this because you have an account.';

// One filled-in example of every email, so a template asking for a value nobody gives fails here.
const EXAMPLES: { [Name in EmailName]: EmailValues[Name] } = {
  'account/welcome': { first_name: 'Anna' },
  'account/sign-in-link': { url, minutes: 10, reason },
  'account/invite': {
    workspace_name: 'Acme Ltd',
    invited_by: 'Anna Smith',
    button_label: 'Open Acme Ltd',
    url,
    minutes: 10,
    reason,
  },
  'mailbox/ready': { mailbox_email: 'anna@acme.com' },
  'mailbox/health': { title: 'Sending paused for anna@acme.com', inbox: 'anna@acme.com', change: 'Paused.', reason },
  'updates/widen-brief': {
    brief_text: 'Salons',
    companies_left: '1 company',
    brief_url: 'https://example.com/c',
    reason,
  },
  'updates/weekly-report': {
    first_name: 'Anna',
    week_start: 'Oct 26, 2026',
    week_end: 'Nov 1, 2026',
    sent: '200',
    sent_change: '+100%',
    delivered: '196',
    delivered_rate: '98',
    opened: '50',
    open_rate: '25.5',
    replies: '10',
    reply_rate: '5.1',
    waiting: '3',
    bounced: '4',
    bounce_rate: '2',
    unsubscribed: '1',
    out_of_office: '2',
    interested_people: [{ name: 'Jo', company: 'Acme', snippet: 'Yes please', reply_url: 'https://example.com/i' }],
    campaigns: [{ name: 'Salons', sent: '200', replies: '10', waiting: '3' }],
    preferences_url: 'https://example.com/settings',
  },
  'account/terms-updated': {
    first_name: 'Anna',
    effective_date: 'December 1, 2026',
    changes: [{ title: 'Clearer rules', summary: 'Plain words.' }],
    terms_changes_url: 'https://example.com/terms',
  },
};

const render = <Name extends EmailName>(name: Name, values: EmailValues[Name] = EXAMPLES[name]) =>
  renderEmail(name, 'anna@acme.com', values, context);

describe('renderEmail', () => {
  it('fills every email completely: subject, body, footer, hosted logo and a plain-text part', () => {
    for (const name of Object.keys(EMAIL_SUBJECTS) as EmailName[]) {
      const email = render(name);
      expect(email.subject, name).not.toMatch(/\{\{|undefined/);
      expect(email.html, name).not.toMatch(/\{\{|undefined/);
      expect(email.html, name).toContain('src="https://www.example.com/brand/leadoko-logo.png"');
      expect(email.text, name).toContain('Leadoko');
      expect(email.text, name).not.toMatch(/<[a-z]/i);
    }
  });

  it('escapes every value, so text can never become HTML', () => {
    const email = render('mailbox/health', {
      ...EXAMPLES['mailbox/health'],
      inbox: '<script>x</script>',
      change: 'Tom & "Jerry"',
    });

    expect(email.html).not.toContain('<script>x');
    expect(email.html).toContain('&lt;script&gt;');
    expect(email.html).toContain('Tom &amp; &quot;Jerry&quot;');
  });

  it('fills the subject as plain text', () => {
    const email = render('account/invite', { ...EXAMPLES['account/invite'], invited_by: 'Tom & Jerry' });
    expect(email.subject).toBe('Tom & Jerry added you to Acme Ltd on Leadoko');
  });

  it('puts the sign-in link in the button and as one clean line of text', () => {
    const email = render('account/sign-in-link');

    // Handlebars also escapes '=' in links (&#x3D;); a browser reads it back as '='.
    expect(email.html).toContain(Handlebars.escapeExpression(url));
    expect(email.text).toContain(`Sign in to Leadoko: ${url}`);
    expect(email.text).toContain('expires in 10 minutes');
  });

  it('says so when someone tries to sign up with an address that already has an account', () => {
    const existing = render('account/sign-in-link', {
      ...EXAMPLES['account/sign-in-link'],
      existing_account: true,
      email: 'anna@acme.com',
    });

    expect(existing.subject).toBe('You already have a Leadoko account');
    expect(existing.text).toContain('Someone asked to create a Leadoko account with anna@acme.com');
    expect(existing.text).toContain(`Sign in to Leadoko: ${url}`);
    expect(render('account/sign-in-link').subject).toBe('Your Leadoko sign-in link');
    expect(render('account/sign-in-link').text).not.toContain('already has one');
  });

  it('says the account is free and leaves out empty lists', () => {
    expect(render('account/welcome').text).toContain('Leadoko is free.');
    const quiet = render('updates/weekly-report', {
      ...EXAMPLES['updates/weekly-report'],
      interested_people: [],
      campaigns: [],
    });
    expect(quiet.text).not.toContain('Waiting for your reply');
    expect(quiet.text).not.toContain('By campaign');
  });

  it('shows "Turn off weekly reports" only in the weekly report', () => {
    expect(render('updates/weekly-report').text).toContain('Turn off weekly reports');
    expect(render('account/welcome').text).not.toContain('Turn off weekly reports');
  });
});

describe('htmlToText', () => {
  it('writes links out after their label, once when the label is the link, and decodes entities', () => {
    expect(htmlToText('<p>Read <a href="https://x.com">the terms</a> &amp; more&nbsp;now</p>')).toBe(
      'Read the terms: https://x.com & more now'
    );
    expect(htmlToText('<p><a href="https://x.com">https://x.com</a></p>')).toBe('https://x.com');
  });
});
