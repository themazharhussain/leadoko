import '@leadoko/application-generic/config/load-env';
import { SIGN_IN_LINK_MINUTES } from '@leadoko/application-generic/auth/link-email';
import { loadConfig } from '@leadoko/application-generic/config/config';
import { emailContextFrom } from '@leadoko/application-generic/notify/email-links';
import { renderEmail } from '@leadoko/application-generic/notify/render-email';
import { createSystemMailer, type SystemEmail } from '@leadoko/application-generic/notify/system-mailer';
import { weeklyReportValues } from '@leadoko/application-generic/stats/weekly-report-values';
import { Logger } from '@nestjs/common';

// Script: sends every email we send our own users, filled with example details, to one of our test inboxes. Usage: npm run script -- send-test-emails <test inbox>
// Only an address in TEST_RECIPIENTS is accepted, so a typo can never email a customer. The example details are
// the designers' sample data (leadoko-emails/build.py), so each email reads as it will for a real customer.

const to = process.argv[2]?.trim().toLowerCase();
const config = loadConfig(process.env);
const print = (line: string) => process.stdout.write(`${line}\n`);

if (!to || !config.TEST_RECIPIENTS.map((address) => address.toLowerCase()).includes(to)) {
  print(`Give one of the TEST_RECIPIENTS addresses: ${config.TEST_RECIPIENTS.join(', ') || '(none set)'}`);
  process.exitCode = 1;
} else {
  const mailer = createSystemMailer(config, new Logger('SendTestEmails'));
  let sent = 0;
  for (const email of examples(to)) {
    await mailer.send(email);
    sent += 1;
    print(`sent  ${email.subject}`);
  }
  print(`${sent} emails sent to ${to} through ${config.SYSTEM_EMAIL_PROVIDER}.`);
}

function examples(address: string): SystemEmail[] {
  const context = emailContextFrom(config);
  const link = `${config.API_URL}/api/v1/auth/magic-link/verify?token=example&callbackURL=${encodeURIComponent(config.CUSTOMER_URL)}`;
  const mailbox = 'sarah@glowstudio.co.uk';
  const minutes = SIGN_IN_LINK_MINUTES;
  const reason = `You received this because someone asked to sign in to Leadoko with ${address}.`;
  return [
    renderEmail('account/welcome', address, { first_name: 'Sarah', free_emails: '100' }, context),
    renderEmail('account/sign-in-link', address, { url: link, minutes, reason }, context),
    renderEmail(
      'account/sign-in-link',
      address,
      { existing_account: true, email: address, url: link, minutes, reason },
      context
    ),
    renderEmail(
      'account/invite',
      address,
      {
        workspace_name: 'Glow Studio',
        invited_by: 'Sarah Mitchell',
        button_label: 'Open Glow Studio',
        url: link,
        minutes,
        reason: `You received this because Sarah Mitchell added ${address} to Glow Studio on Leadoko.`,
      },
      context
    ),
    renderEmail(
      'mailbox/warming',
      address,
      { mailbox_email: mailbox, warmup_start_date: '2 November 2026', warmup_ready_date: '26 November 2026' },
      context
    ),
    renderEmail('mailbox/ready', address, { mailbox_email: mailbox, health_score: '98', inbox_rate: '97' }, context),
    renderEmail(
      'mailbox/health',
      address,
      {
        title: `Warm-up slowed for ${mailbox}`,
        inbox: `Sarah Mitchell (${mailbox})`,
        change: 'One warm-up email landed in spam, so we are sending fewer for a few days.',
        advice: 'Nothing to do. It speeds back up by itself once it lands in the inbox again.',
        reason: `You received this because you own the Leadoko workspace that ${mailbox} is connected to.`,
      },
      context
    ),
    renderEmail(
      'updates/widen-brief',
      address,
      {
        brief_text: 'Hair salons in the South West with 2 to 20 staff',
        companies_left: '12 companies',
        brief_url: `${config.CUSTOMER_URL}/campaigns`,
        reason: 'You received this because you own the Leadoko workspace this brief belongs to.',
      },
      context
    ),
    renderEmail(
      'updates/weekly-report',
      address,
      weeklyReportValues(
        {
          sent: 842,
          sentLastWeek: 752,
          bounced: 11,
          opened: 412,
          replies: 37,
          waiting: 9,
          unsubscribed: 3,
          outOfOffice: 6,
          waitingPeople: [
            {
              name: 'James Holt',
              company: 'Holt & Co Salons',
              snippet: 'Sounds good, can you do a call Thursday?',
              replyUrl: config.CUSTOMER_URL,
            },
            {
              name: 'Priya Shah',
              company: 'Bloom Aesthetics',
              snippet: 'Yes please, send over pricing.',
              replyUrl: config.CUSTOMER_URL,
            },
          ],
          campaigns: [
            { name: 'Salon owners, South West', sent: 412, replies: 21, waiting: 6 },
            { name: 'Clinics, London', sent: 290, replies: 11, waiting: 2 },
          ],
          usage: { used: 642, allowance: 1000, resetDate: '1 December 2026' },
        },
        {
          firstName: 'Sarah',
          weekStart: '26 Oct 2026',
          weekEnd: '1 Nov 2026',
          preferencesUrl: `${config.CUSTOMER_URL}/settings`,
        }
      ),
      context
    ),
    renderEmail(
      'payment/failed',
      address,
      {
        first_name: 'Sarah',
        plan_name: '1,000 emails a month',
        amount_due: '£94.80',
        card_brand: 'Visa',
        card_last4: '4242',
        attempt_date: '2 November 2026',
        retry_date: '5 November 2026',
        suspend_date: '9 November 2026',
      },
      context
    ),
    renderEmail(
      'payment/invoice',
      address,
      {
        first_name: 'Sarah',
        invoice_number: 'LK-2026-00142',
        invoice_date: '1 November 2026',
        billing_period: '1 to 30 November 2026',
        card_brand: 'Visa',
        card_last4: '4242',
        billing_name: 'Sarah Mitchell',
        billing_company: 'Glow Studio Ltd',
        billing_address: '12 Old Christchurch Road, Bournemouth, BH1 1LG',
        billing_vat_number: 'GB 987 6543 21',
        line_items: [
          { description: 'Leadoko, 1,000 emails a month', detail: 'Unlimited mailboxes included', amount: '£79.00' },
        ],
        subtotal: '£79.00',
        vat_charged: true,
        vat_rate: '20',
        vat_amount: '£15.80',
        total: '£94.80',
        next_amount: '£94.80',
        next_billing_date: '1 December 2026',
        invoice_pdf_url: config.CUSTOMER_URL,
      },
      context
    ),
    renderEmail(
      'payment/upcoming',
      address,
      {
        first_name: 'Sarah',
        plan_name: '1,000 emails a month',
        amount: '£94.80',
        vat_included: true,
        card: 'Visa ending 4242',
        payment_date: '1 December 2026',
      },
      context
    ),
    renderEmail(
      'account/terms-updated',
      address,
      {
        first_name: 'Sarah',
        effective_date: '1 December 2026',
        terms_changes_url: config.WEB_URL,
        changes: [
          { title: 'Clearer rules on who you can email', summary: 'We’ve spelled out what counts as fair outreach.' },
          {
            title: 'Data and privacy',
            summary: 'We’ve explained in more detail how we find and check contact details.',
          },
        ],
      },
      context
    ),
  ];
}
