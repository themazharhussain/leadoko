import { createHash } from 'node:crypto';

// The local mail sandbox (docs/sandbox.md): fake mailboxes on .test domains, a name that can never be a real
// internet domain, served by Mailpit and Dovecot on this machine (sandbox/start-mail.sh).

export const SANDBOX_DATABASE = 'leadoko_sandbox';
export const SANDBOX_PASSWORD = 'sandbox';
export const SANDBOX_HOST = 'localhost';
export const SANDBOX_IMAP_PORT = 1143;
export const SANDBOX_SMTP_PORT = 2525;
export const MAILPIT_API = 'http://127.0.0.1:18025/api/v1';

export const SANDBOX_CLIENT_DOMAIN = 'sunrise.test';

export type SandboxSeed = { address: string; displayName: string; junkShare: number };

// One to three seeds per mailbox provider they stand in for. Microsoft and Yahoo filters are the strictest, so more of what
// reaches them lands in Junk, which gives the seeds' rescue step real work.
export const SANDBOX_SEEDS: readonly SandboxSeed[] = [
  { address: 'hannah.price@gmail-seeds.test', displayName: 'Hannah Price', junkShare: 0.05 },
  { address: 'oliver.grant@gmail-seeds.test', displayName: 'Oliver Grant', junkShare: 0.05 },
  { address: 'chloe.barnes@gmail-seeds.test', displayName: 'Chloe Barnes', junkShare: 0.05 },
  { address: 'sophie.lane@workspace-seeds.test', displayName: 'Sophie Lane', junkShare: 0.05 },
  { address: 'mark.ellis@workspace-seeds.test', displayName: 'Mark Ellis', junkShare: 0.05 },
  { address: 'daniel.moss@m365-seeds.test', displayName: 'Daniel Moss', junkShare: 0.15 },
  { address: 'laura.finch@m365-seeds.test', displayName: 'Laura Finch', junkShare: 0.15 },
  { address: 'grace.hale@outlook-seeds.test', displayName: 'Grace Hale', junkShare: 0.15 },
  { address: 'ben.carver@outlook-seeds.test', displayName: 'Ben Carver', junkShare: 0.15 },
  { address: 'ryan.cole@yahoo-seeds.test', displayName: 'Ryan Cole', junkShare: 0.2 },
];

// Twenty client inboxes, so warm-up traffic has a realistic shape.
const CLIENT_NAMES = [
  'Amelia Hart',
  'James Okafor',
  'Priya Shah',
  'Tom Reid',
  'Isla Morgan',
  'Ethan Brooks',
  'Zara Ahmed',
  'Lucas Bennett',
  'Freya Collins',
  'Noah Patel',
  'Ella Watson',
  'Harry Dixon',
  'Mia Turner',
  'Jack Hughes',
  'Ruby Clarke',
  'Leo Fraser',
  'Poppy Walsh',
  'Arjun Mehta',
  'Lily Foster',
  'Callum Reed',
];

export const SANDBOX_CLIENTS: readonly { address: string; displayName: string }[] = CLIENT_NAMES.map((name) => ({
  address: `${name.toLowerCase().replace(' ', '.')}@${SANDBOX_CLIENT_DOMAIN}`,
  displayName: name,
}));

// Mail to seeds lands in Junk at the seed's share; mail to client inboxes always lands in the inbox.
const CLIENT_JUNK_SHARE = 0;

export function isSandboxAddress(address: string): boolean {
  return /@[a-z0-9-]+\.test$/i.test(address.trim());
}

// Test knobs for the delivery loop (docs/sandbox.md, Test the health rules): a Junk share for every recipient, and
// a share of mail bounced back to the sender instead of delivered.
export type SandboxKnobs = { junkShare?: number; bounceShare?: number };

/** Where the sandbox's "spam filter" files one message for one recipient. The same message always lands the same way. */
export function sandboxFolderFor(recipient: string, messageId: string, knobs: SandboxKnobs = {}): 'INBOX' | 'Junk' {
  const address = recipient.trim().toLowerCase();
  const share =
    knobs.junkShare ?? SANDBOX_SEEDS.find((seed) => seed.address === address)?.junkShare ?? CLIENT_JUNK_SHARE;
  return rollFor(`${address}:${messageId}`) < share ? 'Junk' : 'INBOX';
}

export type SandboxBounce = 'reputation_block' | 'recipient_invalid';

/** Whether this message bounces instead of arriving, and why; half the bounces read as a blocklist refusal. */
export function sandboxBounceFor(recipient: string, messageId: string, knobs: SandboxKnobs = {}): SandboxBounce | null {
  const key = `${recipient.trim().toLowerCase()}:${messageId}`;
  if (rollFor(`${key}:bounce`) >= (knobs.bounceShare ?? 0)) return null;
  return rollFor(`${key}:why`) < 0.5 ? 'reputation_block' : 'recipient_invalid';
}

const BOUNCE_LINES: Record<SandboxBounce, string> = {
  reputation_block: '550 5.7.1 Service unavailable; client host blocked using zen.spamhaus.org',
  recipient_invalid: '550 5.1.1 The email account that you tried to reach does not exist',
};

/** A delivery report (RFC 3464) as a receiving server sends it back, quoting the original's Message-ID. */
export function sandboxBounceMessage(input: {
  sender: string;
  recipient: string;
  messageId: string;
  subject: string;
  why: SandboxBounce;
  at: Date;
}): string {
  const domain = input.recipient.split('@')[1] ?? 'sandbox.test';
  const boundary = `bounce-${rollFor(input.messageId).toString(36).slice(2)}`;
  const line = BOUNCE_LINES[input.why];
  return [
    `From: Mail Delivery System <mailer-daemon@${domain}>`,
    `To: ${input.sender}`,
    'Subject: Undelivered Mail Returned to Sender',
    `Date: ${input.at.toUTCString()}`,
    `Message-ID: <bounce-${boundary}@${domain}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/report; report-type=delivery-status; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    '',
    `Your message to ${input.recipient} could not be delivered.`,
    line,
    '',
    `--${boundary}`,
    'Content-Type: message/delivery-status',
    '',
    `Reporting-MTA: dns; mx.${domain}`,
    '',
    `Final-Recipient: rfc822; ${input.recipient}`,
    'Action: failed',
    `Status: ${line.split(' ')[1]}`,
    `Diagnostic-Code: smtp; ${line}`,
    '',
    `--${boundary}`,
    'Content-Type: text/rfc822-headers',
    '',
    `From: ${input.sender}`,
    `To: ${input.recipient}`,
    `Subject: ${input.subject}`,
    `Message-ID: ${input.messageId}`,
    '',
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

function rollFor(key: string): number {
  return createHash('sha256').update(key).digest().readUInt32BE(0) / 0x1_0000_0000;
}
