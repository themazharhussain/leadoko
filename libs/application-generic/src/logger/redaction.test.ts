import { Writable } from 'node:stream';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { REDACT_PATHS } from './logger.module.js';

function logged(entry: Record<string, unknown>): string {
  let output = '';
  const sink = new Writable({
    write(chunk, _encoding, done) {
      output += String(chunk);
      done();
    },
  });
  pino({ redact: { paths: REDACT_PATHS, censor: '[redacted]' } }, sink).info(entry, 'line');
  return output;
}

describe('log redaction', () => {
  it('hides credentials up to three levels down, as they sit inside a logged error', () => {
    const line = logged({
      mailbox: { appPassword: 'hunter2-app', smtpPassword: 'hunter2-smtp' },
      err: { config: { auth: { pass: 'hunter2-pass' } }, response: { authorization: 'Bearer hunter2-bearer' } },
      tokens: { refreshToken: 'hunter2-refresh', idToken: 'hunter2-id' },
    });

    expect(line).not.toContain('hunter2');
    expect(line).toContain('[redacted]');
  });

  it('hides provider keys, in a request body or a logged error', () => {
    const line = logged({ body: { apiKey: 'hunter2-hunter' }, err: { options: { providerKey: 'hunter2-anthropic' } } });

    expect(line).not.toContain('hunter2');
  });

  it('keeps ordinary fields', () => {
    expect(logged({ mailbox: { id: 'm1', address: 'anna@acme.com' } })).toContain('anna@acme.com');
  });
});
