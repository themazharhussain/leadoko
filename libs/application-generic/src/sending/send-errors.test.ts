import { describe, expect, it } from 'vitest';
import { classifyFetchError, classifyHttpReply, classifySmtpError, classifyTokenError } from './send-errors.js';

// docs/sending.md, Errors. Real replies from real servers belong in these tables (CLAUDE.md, Mail Servers Are Dialects).

describe('classifySmtpError', () => {
  it.each([
    [
      'Gmail wrong app password',
      { code: 'EAUTH', responseCode: 535, response: '535-5.7.8 Username and Password not accepted' },
      'login',
      'auth_failed',
    ],
    [
      'Gmail normal password used',
      { code: 'EAUTH', responseCode: 534, response: '534-5.7.9 Application-specific password required' },
      'login',
      'auth_failed',
    ],
    ['no credentials', { code: 'ENOAUTH' }, 'login', 'auth_failed'],
    ['connection refused', { code: 'ESOCKET', originalCode: 'ECONNREFUSED' }, 'connect', 'not_sent'],
    ['greeting timeout', { code: 'ETIMEDOUT' }, 'connect', 'not_sent'],
    ['login timeout', { code: 'ETIMEDOUT' }, 'login', 'not_sent'],
    [
      'greylisted at RCPT',
      { code: 'EENVELOPE', command: 'RCPT TO', responseCode: 451, response: '451 4.7.1 Try again later' },
      'send',
      'not_sent',
    ],
    [
      'unknown recipient',
      { code: 'EENVELOPE', command: 'RCPT TO', responseCode: 550, response: '550 5.1.1 No such user' },
      'send',
      'rejected',
    ],
    [
      'Gmail daily limit',
      {
        code: 'EENVELOPE',
        command: 'MAIL FROM',
        responseCode: 550,
        response: '550 5.4.5 Daily user sending limit exceeded',
      },
      'send',
      'rejected',
    ],
    [
      'auth needed at MAIL FROM',
      { code: 'EENVELOPE', command: 'MAIL FROM', responseCode: 530, response: '530 5.7.0 Authentication required' },
      'send',
      'auth_failed',
    ],
    [
      'DATA deferred after the message',
      { code: 'EMESSAGE', command: 'DATA', responseCode: 452, response: '452 4.3.1 Insufficient system storage' },
      'send',
      'not_sent',
    ],
    [
      'spam content refused after the message',
      { code: 'EMESSAGE', command: 'DATA', responseCode: 554, response: '554 5.7.1 Message rejected' },
      'send',
      'rejected',
    ],
    ['socket timeout while streaming', { code: 'ETIMEDOUT', command: 'CONN' }, 'send', 'ambiguous'],
    ['connection dropped while streaming', { code: 'ECONNECTION' }, 'send', 'ambiguous'],
    ['something unknown while sending', new Error('boom'), 'send', 'ambiguous'],
  ] as const)('%s → %s', (_case, error, phase, kind) => {
    expect(classifySmtpError(error, phase).kind).toBe(kind);
  });

  it('keeps the server words, cleaned, and the typed code', () => {
    const failure = classifySmtpError({ code: 'EAUTH', response: '535 nope\r\nX-Injected: yes' }, 'login');

    expect(failure.code).toBe('MAILBOX_AUTH_FAILED');
    expect(failure.serverText).toBe('535 nope X-Injected: yes');
  });

  it('asks the mailbox to slow down on 421 or 454, and on nothing else', () => {
    const tooMany = { code: 'EPROTOCOL', responseCode: 421, response: '421 4.7.0 Try again later' };
    expect(classifySmtpError(tooMany, 'connect')).toMatchObject({ kind: 'not_sent', slowDown: true });
    const signIn = { code: 'EPROTOCOL', responseCode: 454, response: '454 4.7.0 Too many login attempts' };
    expect(classifySmtpError(signIn, 'login')).toMatchObject({ kind: 'not_sent', slowDown: true });
    const deferred = { code: 'EENVELOPE', command: 'RCPT TO', responseCode: 421, response: '421 Service busy' };
    expect(classifySmtpError(deferred, 'send')).toMatchObject({ kind: 'not_sent', slowDown: true });
    expect(classifySmtpError({ code: 'ECONNREFUSED' }, 'connect').slowDown).toBe(false);
    expect(classifySmtpError({ code: 'EENVELOPE', responseCode: 450 }, 'send').slowDown).toBe(false);
  });
});

describe('classifyHttpReply', () => {
  it.each([
    [401, '{}', 'send', 'auth_failed'],
    [403, '{"error":{"code":"ErrorAccessDenied","message":"Access is denied."}}', 'before_send', 'auth_failed'],
    [
      403,
      '{"error":{"errors":[{"reason":"userRateLimitExceeded"}],"message":"User-rate limit exceeded"}}',
      'send',
      'not_sent',
    ],
    [429, '{}', 'send', 'not_sent'],
    [429, '{}', 'before_send', 'not_sent'],
    [400, '{"error":{"message":"Invalid To header"}}', 'send', 'rejected'],
    [503, '', 'before_send', 'not_sent'],
    [500, '', 'send', 'ambiguous'],
    [503, '', 'send', 'ambiguous'],
  ] as const)('%i on %s', (status, body, stage, kind) => {
    expect(classifyHttpReply(status, body, stage).kind).toBe(kind);
  });

  it('keeps Graph code and message as the server text', () => {
    const failure = classifyHttpReply(
      403,
      '{"error":{"code":"ErrorAccessDenied","message":"Access is denied."}}',
      'send'
    );

    expect(failure.serverText).toBe('403 ErrorAccessDenied: Access is denied.');
  });
});

describe('slowing down on rate limits', () => {
  it('asks the mailbox to slow down when Gmail or Graph says too many requests', () => {
    expect(classifyHttpReply(429, '{}', 'send').slowDown).toBe(true);
    expect(classifyHttpReply(403, '{"error":{"errors":[{"reason":"userRateLimitExceeded"}]}}', 'send').slowDown).toBe(
      true
    );
    expect(classifyHttpReply(403, '{}', 'send').slowDown).toBe(false);
  });
});

describe('classifyFetchError', () => {
  const failed = (code: string) => Object.assign(new TypeError('fetch failed'), { cause: { code } });

  it('is never ambiguous before the send call', () => {
    expect(classifyFetchError(failed('ECONNRESET'), 'before_send').kind).toBe('not_sent');
  });

  it('is safe on the send call when the connection never opened', () => {
    expect(classifyFetchError(failed('ENOTFOUND'), 'send').kind).toBe('not_sent');
    expect(classifyFetchError(failed('UND_ERR_CONNECT_TIMEOUT'), 'send').kind).toBe('not_sent');
  });

  it('is ambiguous on the send call once the request may have been written', () => {
    expect(classifyFetchError(failed('ECONNRESET'), 'send').kind).toBe('ambiguous');
    expect(classifyFetchError(new DOMException('timed out', 'TimeoutError'), 'send').kind).toBe('ambiguous');
  });
});

describe('classifyTokenError', () => {
  it('treats a revoked sign-in as an auth failure', () => {
    expect(classifyTokenError('invalid_grant').kind).toBe('auth_failed');
    expect(classifyTokenError('unauthorized_client').kind).toBe('auth_failed');
  });

  it('treats a bad moment at the provider as safe to retry', () => {
    expect(classifyTokenError('temporarily_unavailable').kind).toBe('not_sent');
    expect(classifyTokenError(undefined).kind).toBe('not_sent');
  });
});
