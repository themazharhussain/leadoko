import { ImapFlow } from 'imapflow';
import { createTransport } from 'nodemailer';
import { AppError } from '../../errors/error-codes.js';
import { mailHostRules } from './mail-host-rules.js';
import type { Server, ServerSettings } from './mail-servers.js';
import { publicAddressFor } from './public-host.js';

// Logs in to a mailbox's IMAP and SMTP servers and logs out again. Nothing is read or sent. Used by every
// password-based connect (Google app password, Zoho, Namecheap, any IMAP/SMTP) before anything is saved.

const TIMEOUT_MS = 15_000;

export type Login = { imapUser: string; imapPassword: string; smtpUser: string; smtpPassword: string };

export async function verifyMailLogin(settings: ServerSettings, login: Login): Promise<void> {
  await verifyImap(settings.imap, login.imapUser, login.imapPassword);
  await verifySmtp(settings.smtp, login.smtpUser, login.smtpPassword);
}

async function verifyImap(server: Server, user: string, pass: string): Promise<void> {
  const address = await publicAddressFor(server.host);
  const client = new ImapFlow({
    host: address,
    // The certificate is still checked against the name, not the address we connect to.
    servername: server.host,
    port: server.port,
    secure: server.security === 'tls',
    // On a STARTTLS port the upgrade is required: the password is never sent unencrypted.
    doSTARTTLS: server.security === 'starttls' ? true : undefined,
    tls: { rejectUnauthorized: mailHostRules().checkCertificates },
    auth: { user, pass },
    logger: false,
    verifyOnly: true,
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });
  // A connection that fails later emits 'error'; without a listener that would crash the process.
  client.on('error', () => {});
  try {
    await client.connect();
  } catch (error) {
    throw toLoginError(error, server);
  }
}

async function verifySmtp(server: Server, user: string, pass: string): Promise<void> {
  try {
    await smtpTransport(server, await publicAddressFor(server.host), user, pass).verify();
  } catch (error) {
    // Many networks block 465; 587 with STARTTLS on the same server is the standard alternative.
    if (server.port !== 465 || !isNetworkError(error)) throw toLoginError(error, server);
    const fallback: Server = { host: server.host, port: 587, security: 'starttls' };
    try {
      await smtpTransport(fallback, await publicAddressFor(server.host), user, pass).verify();
    } catch (fallbackError) {
      throw toLoginError(fallbackError, fallback);
    }
  }
}

function smtpTransport(server: Server, address: string, user: string, pass: string) {
  return createTransport({
    host: address,
    port: server.port,
    secure: server.security === 'tls',
    requireTLS: server.security === 'starttls',
    tls: { servername: server.host, rejectUnauthorized: mailHostRules().checkCertificates },
    auth: { user, pass },
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });
}

type MailError = { authenticationFailed?: boolean; code?: string; responseCode?: number; response?: string };

const CERTIFICATE_ERRORS = new Set([
  'CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'ERR_TLS_CERT_ALTNAME_INVALID',
]);

function toLoginError(error: unknown, server: Server): AppError {
  if (error instanceof AppError) return error;
  const mail = (error ?? {}) as MailError;
  // Gmail's 534 5.7.9 "Application-specific password required": the normal Google password was used.
  if (mail.responseCode === 534 || /application-specific password/i.test(mail.response ?? '')) {
    return new AppError('MAILBOX_NOT_APP_PASSWORD');
  }
  if (mail.authenticationFailed || mail.code === 'EAUTH' || mail.responseCode === 535) {
    return new AppError('MAILBOX_WRONG_PASSWORD');
  }
  if (CERTIFICATE_ERRORS.has(mail.code ?? '')) {
    return new AppError(
      'MAILBOX_CERTIFICATE_INVALID',
      `The server ${server.host} did not present a valid certificate. Check the server name.`
    );
  }
  return new AppError(
    'MAILBOX_SERVER_UNREACHABLE',
    `We could not connect to ${server.host} on port ${server.port}. Check the server name, port and encryption.`
  );
}

function isNetworkError(error: unknown): boolean {
  const code = (error as MailError | undefined)?.code ?? '';
  return ['ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET', 'ESOCKET', 'EHOSTUNREACH', 'ENETUNREACH'].includes(code);
}
