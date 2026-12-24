import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { openSecret, sealSecret, secretKeyFromBase64 } from './secrets.js';

const key = randomBytes(32);

describe('sealSecret / openSecret', () => {
  it('round-trips a value', () => {
    expect(openSecret(sealSecret('refresh-token-123', key), key)).toBe('refresh-token-123');
  });

  it('gives a different result each time for the same value', () => {
    expect(sealSecret('same', key)).not.toBe(sealSecret('same', key));
  });

  it('refuses a value sealed with another key', () => {
    const sealed = sealSecret('secret', key);

    expect(() => openSecret(sealed, randomBytes(32))).toThrow();
  });

  it('refuses a value that was altered', () => {
    const [version, iv, tag, ciphertext = ''] = sealSecret('secret', key).split('.');
    const altered = Buffer.from(ciphertext, 'base64');
    altered[0] = (altered[0] ?? 0) ^ 1;

    expect(() => openSecret([version, iv, tag, altered.toString('base64')].join('.'), key)).toThrow();
  });

  it('refuses a shortened authentication tag', () => {
    const [version, iv, tag = '', ciphertext] = sealSecret('secret', key).split('.');
    const shortTag = Buffer.from(tag, 'base64').subarray(0, 4).toString('base64');

    expect(() => openSecret([version, iv, shortTag, ciphertext].join('.'), key)).toThrow('Unrecognised');
  });
});

describe('sealSecret with a context', () => {
  const context = 'provider-key:workspace-1:hunter';

  it('round-trips with the same context', () => {
    expect(openSecret(sealSecret('hunter-key', key, context), key, context)).toBe('hunter-key');
  });

  it('refuses another context, as when a sealed value is copied to another workspace or provider', () => {
    const sealed = sealSecret('hunter-key', key, context);

    expect(() => openSecret(sealed, key, 'provider-key:workspace-2:hunter')).toThrow();
    expect(() => openSecret(sealed, key, 'provider-key:workspace-1:anthropic')).toThrow();
    expect(() => openSecret(sealed, key)).toThrow();
  });

  it('keeps old values sealed without a context readable', () => {
    expect(openSecret(sealSecret('old-token', key), key)).toBe('old-token');
  });

  it('refuses to open a value sealed without a context when one is asked for', () => {
    expect(() => openSecret(sealSecret('old-token', key), key, context)).toThrow();
  });
});

describe('secretKeyFromBase64', () => {
  it('refuses a key that is not 32 bytes', () => {
    expect(() => secretKeyFromBase64(randomBytes(16).toString('base64'))).toThrow('32 bytes');
  });
});
