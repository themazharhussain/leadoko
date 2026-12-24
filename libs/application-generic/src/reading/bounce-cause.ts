// Why a receiving server refused one of our emails, read from the start of the bounce (docs/sending.md, Bounce cause).
// Five causes. The free first pass matches well-known SMTP refusal phrases plus the providers' own codes; only what it cannot place may be
// asked of Claude afterwards (bounce-ai-prompt.ts). Pure, so every provider's wording is a row in the test table.

// Stored on inbound_messages.bounceCause, so renaming one changes history.
export const BOUNCE_CAUSES = ['reputation_block', 'recipient_invalid', 'mailbox_full', 'transient', 'other'] as const;
export type BounceCause = (typeof BOUNCE_CAUSES)[number];
export const BOUNCE_CAUSE_SOURCES = ['rules', 'ai'] as const;
export type BounceCauseSource = (typeof BOUNCE_CAUSE_SOURCES)[number];

// The sender's server, domain or message was refused: blocklists, reputation, spam filters, sender policy. Checked
// first, because a reputation refusal often also says "recipient rejected" or "try again later".
const REPUTATION_BLOCK = [
  /spamhaus|spamcop|barracuda|sorbs\.net|uceprotect|surbl/,
  /block ?list|black ?list|\b(rbl|dnsbl)\b|blocked using|listed (in|at|on)\b/,
  /reputation/,
  // Microsoft: "part of their network is on our block list (S3150)", banned sender, unauthenticated sender.
  /\bs3(140|150)\b|5\.7\.(606|511|708|750)\b/,
  // Gmail: "unsolicited mail", "unusual rate of unsolicited mail", unauthenticated sender (5.7.26, 5.7.27).
  /unsolicited|5\.7\.2[67]\b|unauthenticated/,
  // Yahoo: TSS04 "unexpected volume or user complaints", TSS09 "permanently deferred".
  /\[?tss0[49]\]?|user complaints/,
  /(detected|identified|classified|rejected|blocked) as spam|likely spam|spam content|policy reasons|local policy|security policy/,
];

const RECIPIENT_INVALID = [
  /user unknown|unknown user|no such (user|recipient|mailbox)|(user|recipient|mailbox|address|account) (not found|unknown)/,
  /recipient address rejected|recipient rejected|invalid (recipient|mailbox)|mailbox unavailable|nosuchuser/,
  /(mailbox|account|address) (is )?(disabled|does not exist|doesn't exist)|has been disabled|does not exist/,
  /unroutea?ble address|not a valid mailbox|recipientnotfound|doesn't have an? [\w.-]* ?account/,
  /(?<![\d.])5\.1\.(1|10)(?![\d.])/,
];

const MAILBOX_FULL = [
  /mailbox (is )?full|over ?quota|quota exceeded|exceeded (its|the|their)? ?(storage|quota)|insufficient storage|out of storage/,
  /(?<![\d.])[45]\.2\.2(?![\d.])/,
];

const TRANSIENT = [
  /grey-?list|gray-?list|try again later|temporar(y|ily)|server busy|too many connections/,
  /^action: delayed$/m,
  /(?<![\d.])4\.\d{1,3}\.\d{1,3}(?![\d.])/,
];

// Where a bounce starts quoting the email that failed. Our own words are not the server's reason.
const ORIGINAL_MESSAGE_STARTS =
  /content-type:\s*(message\/rfc822|text\/rfc822-headers)|-{2,}\s*original message|original message headers/;

/** The cause of a bounce from the first slice of its raw message (headers, then the report). */
export function classifyBounce(raw: string): BounceCause {
  const report = bounceReportText(raw);
  if (!report) return 'other';
  if (matchesAny(report, REPUTATION_BLOCK)) return 'reputation_block';
  if (matchesAny(report, RECIPIENT_INVALID)) return 'recipient_invalid';
  if (matchesAny(report, MAILBOX_FULL)) return 'mailbox_full';
  if (matchesAny(report, TRANSIENT)) return 'transient';
  return 'other';
}

/**
 * The report only, lower-cased: past the bounce's own headers (anti-spam stamps there say nothing about why) and before
 * the quoted original, with quoted-printable soft breaks joined so a phrase split over two lines still reads as one.
 */
export function bounceReportText(raw: string): string {
  const text = raw.replace(/\r\n/g, '\n');
  const bodyStart = text.indexOf('\n\n');
  const body = (bodyStart === -1 ? text : text.slice(bodyStart + 2)).replace(/=\n/g, '').toLowerCase();
  const end = body.search(ORIGINAL_MESSAGE_STARTS);
  return (end === -1 ? body : body.slice(0, end)).replace(/[ \t]+/g, ' ');
}

function matchesAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text));
}
