import { describe, expect, it } from 'vitest';
import { type BounceCause, classifyBounce } from './bounce-cause.js';

// A raw bounce as the readers hand it over: the bounce's own headers, a blank line, the report, then the quoted email.
function bounce(
  report: string,
  quoted = 'Subject: Quick question\r\n\r\nHi Sam, our blacklist of spam words...'
): string {
  return [
    'From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>',
    'X-Microsoft-Antispam: BCL:0;',
    'X-Spam-Status: No, score=-0.1 reputation=good',
    'Content-Type: multipart/report; report-type=delivery-status; boundary="b1"',
    '',
    '--b1',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    report,
    '--b1',
    'Content-Type: message/rfc822',
    '',
    quoted,
  ].join('\r\n');
}

const CASES: [string, string, BounceCause][] = [
  [
    'Gmail: unsolicited mail',
    '550-5.7.1 [203.0.113.7] Gmail has detected that this message is\r\n550-5.7.1 likely unsolicited mail. To reduce the amount of spam sent to Gmail,\r\n550 5.7.1 this message has been blocked.',
    'reputation_block',
  ],
  [
    'Gmail: rate limited for reputation',
    '421-4.7.28 Gmail has detected an unusual rate of unsolicited mail originating from your SPF domain.',
    'reputation_block',
  ],
  [
    'Gmail: unauthenticated sender',
    "550-5.7.26 Unauthenticated email from acme.com is not accepted due to domain's DMARC policy.",
    'reputation_block',
  ],
  [
    'Microsoft: S3150 block list',
    "550 5.7.1 Unfortunately, messages from [203.0.113.7] weren't sent. Please contact your Internet service provider since part of their network is on our block list (S3150).",
    'reputation_block',
  ],
  [
    'Microsoft: banned sender',
    '550 5.7.511 Access denied, banned sender[203.0.113.7]. To request removal from this list please forward this message to delist@microsoft.com.',
    'reputation_block',
  ],
  [
    'Postfix: Spamhaus RBL',
    'Diagnostic-Code: smtp; 554 5.7.1 Service unavailable; Client host [203.0.113.7] blocked using zen.spamhaus.org; https://www.spamhaus.org/query/ip/203.0.113.7',
    'reputation_block',
  ],
  [
    'Generic: poor reputation, also says recipient rejected',
    '554 5.7.1 <sam@example.org>: Recipient address rejected: Sender has poor reputation',
    'reputation_block',
  ],
  [
    'Yahoo: TSS04 complaints, deferred',
    '421 4.7.0 [TSS04] Messages from 203.0.113.7 temporarily deferred due to unexpected volume or user complaints',
    'reputation_block',
  ],
  [
    'Yahoo: policy reasons',
    '554 5.7.9 Message not accepted for policy reasons. See https://postmaster.yahooinc.com/error-codes',
    'reputation_block',
  ],
  [
    'Gmail: no such user',
    "The response from the remote server was:\r\n550 5.1.1 The email account that you tried to reach does not exist. Please try\r\n550 5.1.1 double-checking the recipient's email address for typos. https://support.google.com/mail/?p=NoSuchUser",
    'recipient_invalid',
  ],
  [
    'Microsoft: recipient not found',
    'Diagnostic-Code: smtp;550 5.1.10 RESOLVER.ADR.RecipientNotFound; Recipient sam@example.org not found by SMTP address lookup',
    'recipient_invalid',
  ],
  [
    'Microsoft: access denied for the recipient',
    '550 5.4.1 Recipient address rejected: Access denied. AS(201806281)',
    'recipient_invalid',
  ],
  [
    'Yahoo: user does not exist',
    "554 delivery error: dd This user doesn't have a yahoo.com account (sam@yahoo.com) [0] - mta1001.mail.ne1.yahoo.com",
    'recipient_invalid',
  ],
  [
    'Postfix: user unknown',
    'Diagnostic-Code: smtp; 550 5.1.1 <sam@example.org>: User unknown in virtual mailbox table',
    'recipient_invalid',
  ],
  [
    'Gmail: over quota',
    "452-4.2.2 The recipient's inbox is out of storage space. Please direct the recipient to\r\n452 4.2.2 https://support.google.com/mail/?p=OverQuotaTemp",
    'mailbox_full',
  ],
  ['Postfix: mailbox full', 'Diagnostic-Code: smtp; 552 5.2.2 <sam@example.org>: Mailbox full', 'mailbox_full'],
  [
    'Postfix: greylisted, delayed',
    'Action: delayed\r\nStatus: 4.7.1\r\nDiagnostic-Code: smtp; 450 4.7.1 <sam@example.org>: Recipient address is greylisted, try again later',
    'transient',
  ],
  [
    'Generic: a code alone',
    'Status: 4.4.1\r\nDiagnostic-Code: X-Postfix; connect to mx.example.org[198.51.100.2]:25: Connection timed out',
    'transient',
  ],
  ['Generic: nothing to go on', 'Status: 5.0.0\r\nDiagnostic-Code: smtp; 554 Transaction failed', 'other'],
];

describe('classifyBounce', () => {
  it.each(CASES)('%s', (_name, report, cause) => {
    expect(classifyBounce(bounce(report))).toBe(cause);
  });

  it("reads past the bounce's own anti-spam headers and stops at the quoted email", () => {
    expect(classifyBounce(bounce('Diagnostic-Code: smtp; 554 Transaction failed'))).toBe('other');
  });

  it('stops at an inline original message too', () => {
    const report = 'Status: 5.0.0\r\n\r\n----- Original message -----\r\nSubject: our blacklist of spam words';
    expect(classifyBounce(bounce(report, ''))).toBe('other');
  });

  it('joins quoted-printable soft breaks so a split phrase still reads', () => {
    expect(classifyBounce(bounce('550 5.7.1 Client host blocked using zen.spam=\r\nhaus.org'))).toBe(
      'reputation_block'
    );
  });

  it('is other for an empty or header-only slice', () => {
    expect(classifyBounce('')).toBe('other');
    expect(classifyBounce('From: mailer-daemon@example.org\r\nX-Spam-Flag: YES')).toBe('other');
  });
});
