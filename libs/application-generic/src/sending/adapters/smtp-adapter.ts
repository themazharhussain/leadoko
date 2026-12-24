import { PRESETS, type Server } from '../../mailboxes/imap/mail-servers.js';
import { type Lookup, publicAddressFor } from '../../mailboxes/imap/public-host.js';
import type { MailboxSecret } from '../../mailboxes/mailbox-secret.js';
import { buildRawMessage } from '../compose.js';
import type { OutboundEmail, SentEmail } from '../outbound-email.js';
import { classifySmtpError, SendFailure } from '../send-errors.js';
import type { MailAdapter, SendContext, SendingMailbox } from './adapter.js';
import type { OpenSmtpSession, SmtpSession } from './smtp-session.js';

// Google app password and every other IMAP/SMTP server (docs/sending.md, SMTP).

// Errors that mean the port is blocked on our side, where the standard 587 alternative usually works.
const BLOCKED_PORT_CODES = new Set(['ETIMEDOUT', 'ESOCKET', 'ECONNECTION', 'ECONNREFUSED']);
const SUBMISSION_FALLBACK: Pick<Server, 'port' | 'security'> = { port: 587, security: 'starttls' };

type SmtpLogin = { server: Server; user: string };

export type SmtpAdapterDeps = { openSession: OpenSmtpSession; lookup?: Lookup };

export function createSmtpAdapter(deps: SmtpAdapterDeps): MailAdapter {
  return {
    async send(context: SendContext, email: OutboundEmail, messageId: string): Promise<SentEmail> {
      const { address } = context.mailbox;
      const login = smtpLoginFor(context.mailbox);
      const raw = await buildRawMessage(address, email, messageId);
      const session = await connect(deps, login.server, domainOf(address));
      try {
        await session.login(login.user, smtpPassword(context.openSecret())).catch((error: unknown) => {
          throw classifySmtpError(error, 'login');
        });
        const accepted = await session.send({ from: address, to: [email.to] }, raw).catch((error: unknown) => {
          throw classifySmtpError(error, 'send');
        });
        // Microsoft 365 and a few others replace the Message-ID; theirs is the one a reply will name.
        return { messageId: accepted.serverMessageId ?? messageId, providerMessageId: accepted.response };
      } finally {
        session.close();
      }
    },
  };
}

/** The SMTP server and login stored when the mailbox was connected. Gmail app passwords always use smtp.gmail.com. */
export function smtpLoginFor(mailbox: SendingMailbox): SmtpLogin {
  if (mailbox.auth === 'app_password') return { server: PRESETS.gmail.smtp, user: mailbox.address };
  const server = mailbox.server;
  if (!server) throw new SendFailure('rejected', 'Mailbox has no SMTP settings');
  return {
    server: { host: server.smtpHost, port: server.smtpPort, security: server.smtpSecurity },
    user: server.smtpUsername ?? server.username,
  };
}

function smtpPassword(secret: MailboxSecret): string {
  if (secret.kind === 'app_password') return secret.password;
  if (secret.kind === 'server_password') return secret.smtpPassword;
  throw new SendFailure('rejected', 'Mailbox login is not an SMTP password');
}

// Connecting writes nothing about the email, so any failure here is safe to retry, and 465 may fall back to 587.
async function connect(deps: SmtpAdapterDeps, server: Server, clientName: string): Promise<SmtpSession> {
  try {
    return await open(deps, server, clientName);
  } catch (error) {
    const code = (error as { code?: string }).code ?? '';
    if (server.port !== 465 || !BLOCKED_PORT_CODES.has(code)) throw classifySmtpError(error, 'connect');
    return open(deps, { ...server, ...SUBMISSION_FALLBACK }, clientName).catch((fallbackError: unknown) => {
      throw classifySmtpError(fallbackError, 'connect');
    });
  }
}

async function open(deps: SmtpAdapterDeps, server: Server, clientName: string): Promise<SmtpSession> {
  const address = await checkedServerAddress(server.host, deps.lookup);
  const session = deps.openSession({
    address,
    host: server.host,
    port: server.port,
    security: server.security,
    clientName,
  });
  try {
    await session.connect();
    return session;
  } catch (error) {
    session.close();
    throw error;
  }
}

/** The stored host was checked at connect; DNS can change since, so it is checked again before every connection. */
export async function checkedServerAddress(host: string, lookup?: Lookup): Promise<string> {
  try {
    return await publicAddressFor(host, lookup);
  } catch (error) {
    const code = (error as { code?: string }).code;
    // A host that now points inside our network will not fix itself by retrying.
    if (code === 'MAILBOX_SERVER_NOT_ALLOWED') throw new SendFailure('rejected', 'Mail host is not public', host);
    throw new SendFailure('not_sent', 'Mail host did not resolve', host);
  }
}

/** "jane@acme.com" → "acme.com": what we greet the SMTP server as, like the customer's own mail program would. */
function domainOf(address: string): string {
  return address.slice(address.lastIndexOf('@') + 1).toLowerCase();
}
