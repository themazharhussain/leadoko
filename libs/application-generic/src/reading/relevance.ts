import type { InboundHeaders } from './headers.js';

// Is this message ours? (docs/reading.md, What is ours; CLAUDE.md, Mailbox secrets: "we read only what the product
// needs"). Pure functions, so every rule is tested on real header samples without a mailbox.

export const INBOUND_KINDS = ['warmup_received', 'reply', 'bounce', 'auto_reply'] as const;
export type InboundKind = (typeof INBOUND_KINDS)[number];

/** What the headers alone say might tie a message to us. Null: nothing could, so it is dropped unseen. */
export type Screening = {
  refCode?: string;
  // Every id the message says it answers, newest first.
  threadIds: string[];
  mayBeBounce: boolean;
};

/** What the database knows: warm-up tokens sent to this mailbox, our Message-IDs, and ids quoted in a bounce. */
export type Evidence = {
  knownTokens: ReadonlySet<string>;
  ourMessageIds: ReadonlySet<string>;
  bounceIds: string[];
};

export type Relevance =
  | { kind: 'warmup_received'; token: string }
  | { kind: 'reply' | 'auto_reply' | 'bounce'; matchedMessageId: string };

// Senders that only ever deliver bounce reports (RFC 3464 servers name themselves this way).
const BOUNCE_SENDERS = /^(mailer-daemon|postmaster|mail-daemon|mailerdaemon)@/i;
// Exchange Online sends its reports from MicrosoftExchange<hex>@tenant.
const EXCHANGE_SENDER = /^microsoftexchange[0-9a-f]{32}@/i;
// A subject alone proves nothing, so it only counts on a message already answering one of ours.
const AUTO_REPLY_SUBJECT = new RegExp(
  [
    '^\\s*(re:\\s*)?(',
    [
      'automatic reply',
      'auto(matic)?[- ]?(reply|response|responder)',
      'autoreply',
      'out of (the )?office',
      'ooo\\b',
      'away from (the |my )?(office|desk)',
      'away:',
      'on (annual |parental |maternity |paternity |sick )?leave',
      'on holiday',
      'on vacation',
      'annual leave',
      'absence',
      'currently away',
      'thank(s| you) for (your|contacting)',
      'we have received your',
      'your (message|email|enquiry|inquiry|request) has been received',
      // German, French, Spanish, Italian, Portuguese, Dutch, Nordic
      'abwesenheitsnotiz',
      'automatische antwort',
      'abwesend',
      'réponse automatique',
      'absence du bureau',
      'absent du bureau',
      'respuesta automática',
      'fuera de la oficina',
      'risposta automatica',
      'fuori ufficio',
      'resposta automática',
      'ausente',
      'automatisch antwoord',
      'afwezig',
      'autosvar',
      'frånvaro',
      'fravær',
      'poissa',
    ].join('|'),
    ')',
  ].join(''),
  'i'
);
// Opening words of an out-of-office or a helpdesk's receipt, for automatic answers sent without the headers or
// subject that would say so. Read only from a message already answering one of ours.
const AUTO_REPLY_TEXT =
  /^(hi|hello|dear [a-z]+|thank(s| you) for your (email|message)[,.!]?)?[\s,.!]*(i am|i'm|im|i will be|i'll be|ill be|we are|our office is)\s+(currently\s+|now\s+)?(out of (the )?office|away|on (annual |parental |maternity |paternity |sick )?leave|on holiday|on vacation|travell?ing|off work|not in the office|out until|back on|back in the office|unavailable)|^(this is an? )?(automatic|automated|auto-generated) (reply|response|message)|^thank(s| you) for (contacting|your (email|message|enquiry|inquiry))[^.!]{0,60}[.!]\s*(we|our team|a member of)|^your (message|email|enquiry|inquiry|request) has been received|limited access to (my )?email|will (respond|reply|get back to you) (to your email )?(when|on|after) (i return|my return|i am back|i'm back)/i;

/** First pass on headers only. Our own copies and messages with nothing pointing at us go no further. */
export function screenMessage(headers: InboundHeaders, ownAddress: string): Screening | null {
  if (headers.from && headers.from === ownAddress.toLowerCase()) return null;
  const threadIds = [...headers.inReplyTo, ...[...headers.references].reverse()];
  const screening: Screening = {
    refCode: headers.refCode,
    threadIds: [...new Set(threadIds)],
    mayBeBounce: isBounce(headers),
  };
  if (!screening.refCode && screening.threadIds.length === 0 && !screening.mayBeBounce) return null;
  return screening;
}

/** Second pass with what the database knows. Null means not ours: nothing about it is stored. */
export function decideRelevance(headers: InboundHeaders, screening: Screening, evidence: Evidence): Relevance | null {
  if (screening.refCode && evidence.knownTokens.has(screening.refCode)) {
    return { kind: 'warmup_received', token: screening.refCode };
  }
  const answered = screening.threadIds.find((id) => evidence.ourMessageIds.has(id));
  if (screening.mayBeBounce) {
    const bounced = answered ?? evidence.bounceIds.find((id) => evidence.ourMessageIds.has(id));
    return bounced ? { kind: 'bounce', matchedMessageId: bounced } : null;
  }
  if (!answered) return null;
  return { kind: isAutoReply(headers) ? 'auto_reply' : 'reply', matchedMessageId: answered };
}

/** A delivery status report (RFC 3464), or a message from a sender that only sends those. */
export function isBounce(headers: InboundHeaders): boolean {
  const contentType = headers.contentType ?? '';
  if (contentType.startsWith('multipart/report') && /report-type="?delivery-status/.test(contentType)) return true;
  const from = headers.from ?? '';
  return BOUNCE_SENDERS.test(from) || EXCHANGE_SENDER.test(from);
}

/** Headers mail systems set on automatic answers (RFC 3834 and the common non-standard ones), then the subject. */
export function isAutoReply(headers: InboundHeaders): boolean {
  if (headers.autoSubmitted && headers.autoSubmitted !== 'no') return true;
  if (headers.xAutoreply || headers.xAutorespond || headers.xAutoreplyFrom || headers.xMailAutoreply) return true;
  if (headers.precedence === 'auto_reply') return true;
  return AUTO_REPLY_SUBJECT.test(headers.subject ?? '');
}

/** A reply whose own opening words are an out-of-office or an automatic receipt, when nothing else said so. */
export function isAutoReplyText(excerpt: string | undefined): boolean {
  return AUTO_REPLY_TEXT.test((excerpt ?? '').replace(/[’]/g, "'").trim().slice(0, 400));
}
