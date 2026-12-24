import { describe, expect, it } from 'vitest';
import { type InboundHeaders, parseHeaderBlock, toInboundHeaders } from './headers.js';
import { decideRelevance, type Evidence, isAutoReply, isAutoReplyText, isBounce, screenMessage } from './relevance.js';

// Header samples copied from real messages (addresses and ids changed), so each provider's own way of saying
// "bounce" or "automatic reply" stays in the table.

const OURS = '<lk.abc123@acme-mail.com>';
const OWN_ADDRESS = 'jane@acme-mail.com';

const headersOf = (raw: string): InboundHeaders => toInboundHeaders(parseHeaderBlock(raw));
const evidence = (overrides: Partial<Evidence> = {}): Evidence => ({
  knownTokens: new Set(),
  ourMessageIds: new Set([OURS]),
  bounceIds: [],
  ...overrides,
});

function decide(raw: string, overrides: Partial<Evidence> = {}) {
  const headers = headersOf(raw);
  const screening = screenMessage(headers, OWN_ADDRESS);
  return screening ? decideRelevance(headers, screening, evidence(overrides)) : null;
}

const SAMPLES = {
  personReply: `From: "Tom Baker" <tom@prospect.co.uk>
Subject: Re: Quick question about your fleet
Message-ID: <CAB1x=abc@mail.gmail.com>
In-Reply-To: ${OURS}
References: <older@acme-mail.com>
 ${OURS}
Content-Type: multipart/alternative; boundary="000"`,
  gmailBounce: `From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>
Subject: Delivery Status Notification (Failure)
Message-ID: <5f2a.bounce@mx.google.com>
Auto-Submitted: auto-replied
Content-Type: multipart/report; boundary="000"; report-type=delivery-status`,
  outlookNdr: `From: Microsoft Outlook <MicrosoftExchange329e71ec88ae4615bbc36ab6ce41109e@prospect.onmicrosoft.com>
Subject: Undeliverable: Quick question about your fleet
In-Reply-To: ${OURS}
References: ${OURS}
Content-Type: multipart/report; report-type=delivery-status;
\tboundary="_000_"`,
  postfixBounce: `From: MAILER-DAEMON@mail.prospect.de (Mail Delivery System)
Subject: Undelivered Mail Returned to Sender
Content-Type: multipart/report; report-type=delivery-status;
\tboundary="8A5B2C"`,
  gmailVacation: `From: Tom Baker <tom@prospect.co.uk>
Subject: Re: Quick question about your fleet
Auto-Submitted: auto-replied
Precedence: bulk
In-Reply-To: ${OURS}
References: ${OURS}`,
  outlookOutOfOffice: `From: Tom Baker <tom@prospect.co.uk>
Subject: Automatic reply: Quick question about your fleet
Auto-Submitted: auto-generated
X-MS-Exchange-Inbox-Rules-Loop: tom@prospect.co.uk
In-Reply-To: ${OURS}`,
  autoreplyHeaderOnly: `From: info@prospect.it
Subject: Grazie per averci contattato
X-Autoreply: yes
In-Reply-To: ${OURS}`,
  outOfOfficeSubjectOnly: `From: tom@prospect.co.uk
Subject: Out of Office until Monday
In-Reply-To: ${OURS}`,
  newsletter: `From: "Deals" <news@shop.example>
Subject: 20% off this weekend
Message-ID: <n1@shop.example>
Precedence: bulk
List-Unsubscribe: <mailto:unsub@shop.example>`,
  strangerThread: `From: friend@elsewhere.example
Subject: Re: lunch
In-Reply-To: <not-ours@elsewhere.example>`,
  warmup: `From: Client Inbox <sam@client-warm.com>
Subject: Did you see the match?
Message-ID: <lk.w1@client-warm.com>
X-Ref-Code: tok-123`,
};

describe('decideRelevance', () => {
  it('stores a person replying to our email as a reply, matched to the email they answered', () => {
    expect(decide(SAMPLES.personReply)).toEqual({ kind: 'reply', matchedMessageId: OURS });
  });

  it('finds our email anywhere in References, not only In-Reply-To', () => {
    const raw = `From: tom@prospect.co.uk\nIn-Reply-To: <their-own@prospect.co.uk>\nReferences: ${OURS} <their-own@prospect.co.uk>`;
    expect(decide(raw)).toEqual({ kind: 'reply', matchedMessageId: OURS });
  });

  it.each([
    ['Gmail vacation responder', SAMPLES.gmailVacation],
    ['Outlook automatic reply', SAMPLES.outlookOutOfOffice],
    ['X-Autoreply header', SAMPLES.autoreplyHeaderOnly],
    ['an out-of-office subject on our thread', SAMPLES.outOfOfficeSubjectOnly],
  ])('stores %s as an auto-reply', (_name, raw) => {
    expect(decide(raw)).toEqual({ kind: 'auto_reply', matchedMessageId: OURS });
  });

  it('stores an Outlook NDR naming our email in its headers as a bounce', () => {
    expect(decide(SAMPLES.outlookNdr)).toEqual({ kind: 'bounce', matchedMessageId: OURS });
  });

  it('stores a Gmail bounce once its body quotes one of our Message-IDs', () => {
    expect(decide(SAMPLES.gmailBounce, { bounceIds: ['<5f2a.bounce@mx.google.com>', OURS] })).toEqual({
      kind: 'bounce',
      matchedMessageId: OURS,
    });
  });

  it('drops a bounce of an email we did not send', () => {
    expect(decide(SAMPLES.postfixBounce, { bounceIds: ['<someone-else@prospect.de>'] })).toBeNull();
  });

  it('stores a warm-up email whose token this seed expects', () => {
    expect(decide(SAMPLES.warmup, { knownTokens: new Set(['tok-123']) })).toEqual({
      kind: 'warmup_received',
      token: 'tok-123',
    });
  });

  it('drops an X-Ref-Code nobody sent to this seed', () => {
    expect(decide(SAMPLES.warmup)).toBeNull();
  });

  it('drops a reply to an email that is not ours', () => {
    expect(decide(SAMPLES.strangerThread)).toBeNull();
  });

  it('drops an out-of-office subject that answers nothing of ours', () => {
    expect(decide('From: tom@prospect.co.uk\nSubject: Out of Office until Monday')).toBeNull();
  });
});

describe('screenMessage', () => {
  it('drops ordinary mail on headers alone, before anything is looked up', () => {
    expect(screenMessage(headersOf(SAMPLES.newsletter), OWN_ADDRESS)).toBeNull();
  });

  it("drops the mailbox's own copies", () => {
    const own = `From: Jane <JANE@acme-mail.com>\nIn-Reply-To: ${OURS}`;
    expect(screenMessage(headersOf(own), OWN_ADDRESS)).toBeNull();
  });

  it('lists In-Reply-To first, then References newest first', () => {
    const raw = 'From: a@b.example\nIn-Reply-To: <c@x>\nReferences: <a@x> <b@x> <c@x>';
    expect(screenMessage(headersOf(raw), OWN_ADDRESS)?.threadIds).toEqual(['<c@x>', '<b@x>', '<a@x>']);
  });
});

describe('isBounce and isAutoReply', () => {
  it.each([
    ['Gmail', SAMPLES.gmailBounce, true],
    ['Outlook', SAMPLES.outlookNdr, true],
    ['Postfix', SAMPLES.postfixBounce, true],
    ['a person', SAMPLES.personReply, false],
    ['a vacation reply', SAMPLES.gmailVacation, false],
  ])('%s bounce: %s', (_name, raw, expected) => {
    expect(isBounce(headersOf(raw))).toBe(expected);
  });

  it.each([
    'Automatic reply: A quick idea for Acme',
    'Out of Office: Re: A quick idea',
    'Re: Away from the office until Monday',
    'On annual leave',
    'Thank you for your email',
    'Your enquiry has been received',
    'Automatische Antwort: Ihre Nachricht',
    'Réponse automatique : absent',
    'Fuera de la oficina',
  ])('knows an automatic answer by its subject: %s', (subject) => {
    expect(isAutoReply(headersOf(`Subject: ${subject}`))).toBe(true);
  });

  it('knows an automatic answer by the headers autoresponders add', () => {
    expect(isAutoReply(headersOf('X-Autoreply-From: jane@acme.com\nSubject: Re: hello'))).toBe(true);
    expect(isAutoReply(headersOf('X-Mail-Autoreply: yes\nSubject: Re: hello'))).toBe(true);
    expect(isAutoReply(headersOf('Subject: Re: A quick idea for Acme'))).toBe(false);
  });

  it('does not treat Auto-Submitted: no or a bulk newsletter as an auto-reply', () => {
    expect(isAutoReply(headersOf('Auto-Submitted: no\nSubject: Re: hello'))).toBe(false);
    expect(isAutoReply(headersOf(SAMPLES.newsletter))).toBe(false);
  });
});

describe('isAutoReplyText', () => {
  it.each([
    'I am currently out of the office until 14 November with limited access to email.',
    "Hi, I'm away on annual leave and back on Monday.",
    'Thank you for your email. I am on holiday until the 20th.',
    'Hello, I will be out of the office this week.',
    'This is an automatic reply. Your message has been received.',
    'Thank you for contacting Acme. We have received your message and a member of our team will reply soon.',
    'Your enquiry has been received and will be answered within 2 working days.',
    'Thanks for your message, I will respond when I return on Monday.',
  ])('an automatic answer: %s', (text) => {
    expect(isAutoReplyText(text)).toBe(true);
  });

  it.each([
    'Thanks for your email. Yes, this sounds useful. Can we talk on Thursday?',
    'I am interested, send me prices please',
    "I'm the owner, happy to chat next week",
    'We are not interested, thanks',
    'Not right now, maybe in the new year.',
    '',
  ])('a person: %s', (text) => {
    expect(isAutoReplyText(text)).toBe(false);
  });
});
