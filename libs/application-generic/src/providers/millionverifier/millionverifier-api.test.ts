import { describe, expect, it } from 'vitest';
import { parseCreditsReply, parseVerifyReply, verificationFromResult, verifyQuery } from './millionverifier-api.js';

describe('verifyQuery', () => {
  it('sends the key, the address and the checker timeout', () => {
    expect(verifyQuery('k1', 'jo+x@acme.co.uk', 20).toString()).toBe('api=k1&email=jo%2Bx%40acme.co.uk&timeout=20');
  });
});

describe('parseVerifyReply', () => {
  const reply = (result: string, extra: Record<string, unknown> = {}) => ({
    email: 'jo@acme.co.uk',
    quality: 'good',
    result,
    resultcode: 1,
    subresult: '',
    free: false,
    role: false,
    didyoumean: '',
    credits: 3454,
    executiontime: 2,
    error: '',
    livemode: true,
    ...extra,
  });

  it('maps the doc rules: ok is valid, catch_all is risky, invalid and disposable are invalid', () => {
    expect(parseVerifyReply(reply('ok'))).toEqual({ verification: 'valid', credits: 3454, failed: false });
    expect(parseVerifyReply(reply('catch_all')).verification).toBe('risky');
    expect(parseVerifyReply(reply('invalid')).verification).toBe('invalid');
    expect(parseVerifyReply(reply('disposable')).verification).toBe('invalid');
  });

  it('never turns an unknown, an error or a new word into a verdict', () => {
    expect(parseVerifyReply(reply('unknown'))).toEqual({ verification: 'unknown', credits: 3454, failed: false });
    expect(parseVerifyReply(reply('error'))).toMatchObject({ verification: 'unknown', failed: true });
    expect(parseVerifyReply(reply('ok', { error: 'Insufficient credits' }))).toMatchObject({
      verification: 'unknown',
      failed: true,
    });
    expect(verificationFromResult('brand_new_state')).toBe('unknown');
  });

  it('reads the credits balance', () => {
    expect(parseCreditsReply({ credits: 12 })).toBe(12);
    expect(() => parseCreditsReply({})).toThrow();
  });
});
