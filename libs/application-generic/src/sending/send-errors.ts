import type { ErrorCode } from '../errors/error-codes.js';
import { SERVER_TEXT_MAX_CHARS } from './limits.js';

// Every way a send can fail, sorted by the one question that matters: could the email have gone out?
// docs/sending.md, Errors. Pure functions, so the whole table is tested without a network.

export const SEND_FAILURE_KINDS = [
  // The provider refused our login or token. Nothing was sent; the mailbox needs reconnecting.
  'auth_failed',
  // Refused or unreachable before the provider accepted anything. Safe to try again.
  'not_sent',
  // The provider answered "no" for good (bad recipient, policy). Nothing was sent; trying again gets the same answer.
  'rejected',
  // It may have gone. Never retried automatically: a duplicate email costs more than a missed one.
  'ambiguous',
] as const;
export type SendFailureKind = (typeof SEND_FAILURE_KINDS)[number];

// The same code is used in logs, mailbox_errors and anything shown to the customer (CLAUDE.md, Errors).
const CODES: Record<SendFailureKind, ErrorCode> = {
  auth_failed: 'MAILBOX_AUTH_FAILED',
  not_sent: 'MAILBOX_SEND_DEFERRED',
  rejected: 'MAILBOX_SEND_REJECTED',
  ambiguous: 'MAILBOX_SEND_UNCONFIRMED',
};

/**
 * A classified send failure. `serverText` is the provider's own words, for mailbox_errors only. `slowDown` means the
 * server asked us to send less for a while, so the mailbox cools down (SEND_COOL_DOWN_MS).
 */
export class SendFailure extends Error {
  readonly kind: SendFailureKind;
  readonly code: ErrorCode;
  readonly serverText?: string;
  readonly slowDown: boolean;

  constructor(kind: SendFailureKind, reason: string, serverText?: string, slowDown = false) {
    super(reason);
    this.name = 'SendFailure';
    this.kind = kind;
    this.code = CODES[kind];
    this.serverText = serverText === undefined ? undefined : cleanServerText(serverText);
    this.slowDown = slowDown;
  }
}

/** Where an SMTP error happened. Only `send` can have handed the message over. */
export type SmtpPhase = 'connect' | 'login' | 'send';

type SmtpError = { code?: string; responseCode?: number; response?: string; command?: string; message?: string };

// Replies that mean "your login is not accepted", wherever in the session they come.
const SMTP_AUTH_CODES = new Set([530, 534, 535]);
// "Too many connections, try later" (421) and "temporary sign-in refusal" (454): the server wants fewer of us.
const SMTP_SLOW_DOWN_CODES = new Set([421, 454]);

export function classifySmtpError(error: unknown, phase: SmtpPhase): SendFailure {
  if (error instanceof SendFailure) return error;
  const smtp = (error ?? {}) as SmtpError;
  const text = smtp.response ?? smtp.code ?? smtp.message;
  const reply = smtp.responseCode;

  if (smtp.code === 'EAUTH' || smtp.code === 'ENOAUTH' || (reply && SMTP_AUTH_CODES.has(reply))) {
    return new SendFailure('auth_failed', 'SMTP login refused', text);
  }
  const slowDown = reply !== undefined && SMTP_SLOW_DOWN_CODES.has(reply);
  // Before MAIL FROM nothing about the message has been written.
  if (phase !== 'send') return new SendFailure('not_sent', `SMTP ${phase} failed`, text, slowDown);

  // The server answered a command or the end of the message with a refusal: it did not take the email.
  const refused = (smtp.code === 'EENVELOPE' || smtp.code === 'EMESSAGE') && reply !== undefined && reply >= 400;
  if (refused) {
    return reply >= 500
      ? new SendFailure('rejected', `SMTP ${smtp.command ?? 'send'} refused`, text)
      : new SendFailure('not_sent', `SMTP ${smtp.command ?? 'send'} deferred`, text, slowDown);
  }
  // A timeout or dropped connection once the envelope started may still have delivered.
  return new SendFailure('ambiguous', 'SMTP connection lost during send', text);
}

/** Before the call that sends (tokens, drafts), or the call itself. */
export type HttpStage = 'before_send' | 'send';

const RATE_LIMIT_REASONS = /rateLimitExceeded|userRateLimitExceeded|ApplicationThrottled|MailboxConcurrency/i;

/** An HTTP error reply from Gmail or Graph. A 4xx is a definite "no", so nothing was sent. */
export function classifyHttpReply(status: number, body: string, stage: HttpStage): SendFailure {
  const text = `${status} ${providerMessage(body)}`;
  if (status === 429) return new SendFailure('not_sent', 'Provider rate limit', text, true);
  // Gmail answers some rate limits with 403, so those are retried rather than treated as a lost login.
  if (status === 403 && RATE_LIMIT_REASONS.test(body)) {
    return new SendFailure('not_sent', 'Provider rate limit', text, true);
  }
  if (status === 401 || status === 403) return new SendFailure('auth_failed', 'Provider refused the token', text);
  if (status >= 400 && status < 500) return new SendFailure('rejected', 'Provider refused the email', text);
  // A server error on the call that sends may have happened after the email was queued.
  if (stage === 'send') return new SendFailure('ambiguous', 'Provider error while sending', text);
  return new SendFailure('not_sent', 'Provider error before sending', text);
}

// OAuth answers that mean the sign-in or the company approval itself is gone. Others (temporarily_unavailable,
// invalid_client, which is our own app's setting) say nothing about the mailbox.
const REVOKED_TOKEN_ERRORS = new Set([
  'invalid_grant',
  'interaction_required',
  'consent_required',
  'unauthorized_client',
  'access_denied',
]);

/** An OAuth answer meaning the stored sign-in itself is gone, as opposed to a bad moment or our own setting. */
export function isRevokedTokenError(oauthError: string | undefined): boolean {
  return oauthError !== undefined && REVOKED_TOKEN_ERRORS.has(oauthError);
}

/**
 * A token service reply without a token. A 429 or 5xx is the service being busy or down, whatever error it names,
 * so it is always tried again later and never marks a mailbox for reconnecting.
 */
export function classifyTokenReply(status: number, oauthError: string | undefined): SendFailure {
  if (status === 429 || status >= 500) {
    return new SendFailure('not_sent', 'Token service unavailable', `${status} ${oauthError ?? ''}`);
  }
  return classifyTokenError(oauthError);
}

/** Getting a token failed. That always happens before anything is sent. */
export function classifyTokenError(oauthError: string | undefined): SendFailure {
  if (isRevokedTokenError(oauthError)) {
    return new SendFailure('auth_failed', 'Provider refused the stored sign-in', oauthError);
  }
  return new SendFailure('not_sent', 'Could not get an access token', oauthError ?? 'no reply');
}

// Network errors that mean the connection never opened, so no request was written.
const NEVER_CONNECTED = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
  'CERT_HAS_EXPIRED',
  'ERR_TLS_CERT_ALTNAME_INVALID',
]);

/** `fetch` itself threw: no HTTP reply at all. */
export function classifyFetchError(error: unknown, stage: HttpStage): SendFailure {
  if (error instanceof SendFailure) return error;
  const code = networkCode(error);
  if (stage === 'before_send' || NEVER_CONNECTED.has(code)) {
    return new SendFailure('not_sent', 'Provider unreachable', code);
  }
  return new SendFailure('ambiguous', 'Connection lost while sending', code);
}

/** One line, no control characters, bounded. Tokens never appear in provider replies, so nothing else is cut. */
export function cleanServerText(text: string): string {
  const cleaned = Array.from(text, (char) => (char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f ? ' ' : char))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, SERVER_TEXT_MAX_CHARS);
}

// Gmail and Graph both answer { error: { message } }; Graph adds a code such as ErrorAccessDenied.
function providerMessage(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { code?: string | number; message?: string } };
    const code = typeof parsed.error?.code === 'string' ? `${parsed.error.code}: ` : '';
    return `${code}${parsed.error?.message ?? ''}`.trim() || body;
  } catch {
    return body;
  }
}

function networkCode(error: unknown): string {
  const failure = error as { name?: string; code?: string; cause?: { code?: string; name?: string } } | undefined;
  return failure?.cause?.code ?? failure?.code ?? failure?.cause?.name ?? failure?.name ?? 'unknown';
}
