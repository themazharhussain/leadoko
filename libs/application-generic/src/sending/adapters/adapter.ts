import type { MAILBOX_AUTH, MAILBOX_PROVIDERS, MailServer } from '../../mailboxes/mailbox.schema.js';
import type { MailboxSecret } from '../../mailboxes/mailbox-secret.js';
import type { OutboundEmail, SentEmail } from '../outbound-email.js';
import { SendFailure } from '../send-errors.js';

// One interface for every way a mailbox can be connected (docs/sending.md, Providers). Adapters only talk to the
// provider; the reservation, the lease and the mailbox record are the send service's job.

export type SendingMailbox = {
  id: string;
  address: string;
  provider: (typeof MAILBOX_PROVIDERS)[number];
  auth: (typeof MAILBOX_AUTH)[number];
  server?: MailServer;
  // Microsoft whole company: the organisation the app token is for.
  tenantId?: string;
};

export type SendContext = {
  mailbox: SendingMailbox;
  // Opens the sealed login. Adapters call it only right before the provider call that needs it, and never keep it.
  openSecret: () => MailboxSecret;
  // Stores a login the provider replaced (Microsoft may rotate a refresh token on every use).
  saveSecret: (secret: MailboxSecret) => Promise<void>;
  // The login as stored now, read again from the database: another job may have replaced it since this one began.
  reloadSecret: () => Promise<MailboxSecret>;
  // Microsoft assigns the Message-ID itself; this records it before the send call, so an unclear send can be matched.
  recordMessageId: (messageId: string) => Promise<void>;
};

export type MailAdapter = {
  /** Sends one email. Throws a SendFailure saying whether it could have gone out. */
  send(context: SendContext, email: OutboundEmail, messageId: string): Promise<SentEmail>;
};

export type MailAdapters = { smtp: MailAdapter; gmailApi: MailAdapter; graph: MailAdapter };

/** The provider API a mailbox is reached through: its own login (SMTP and IMAP), the Gmail API, or Graph. */
export type ConnectionKind = 'password' | 'gmailApi' | 'graph';

/** How this mailbox was connected (docs/connect.md, Scope at launch). Sending and reading both choose by this. */
export function connectionKind(mailbox: { provider: string; auth: string }): ConnectionKind {
  const way = `${mailbox.provider}/${mailbox.auth}`;
  switch (way) {
    case 'google/app_password':
    case 'imap/password':
      return 'password';
    case 'google/delegation':
      return 'gmailApi';
    case 'microsoft/oauth':
    case 'microsoft/delegation':
      return 'graph';
    default:
      // Nothing ever connects a mailbox this way; using it would only fail the same way every time.
      throw new SendFailure('rejected', `No way to send from a ${way} mailbox`);
  }
}

/** The adapter for how this mailbox was connected. */
export function pickAdapter(adapters: MailAdapters, mailbox: { provider: string; auth: string }): MailAdapter {
  const kind = connectionKind(mailbox);
  return kind === 'password' ? adapters.smtp : adapters[kind];
}
