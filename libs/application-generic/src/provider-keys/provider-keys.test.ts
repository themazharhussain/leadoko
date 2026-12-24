import { describe, expect, it } from 'vitest';
import { emptyView, keyContext, lastFour, providerKeyBody, providerKeyParam } from './provider-keys.js';

describe('lastFour', () => {
  it('keeps only the last four characters', () => {
    expect(lastFour('sk-ant-api03-abcdefgh1a2b')).toBe('1a2b');
    expect(lastFour('abcd')).toBe('abcd');
  });
});

describe('keyContext', () => {
  it('is different for every workspace and every provider', () => {
    const base = keyContext('w1', 'hunter');
    expect(keyContext('w2', 'hunter')).not.toBe(base);
    expect(keyContext('w1', 'anthropic')).not.toBe(base);
  });
});

describe('providerKeyBody', () => {
  it('trims and accepts a normal key', () => {
    expect(providerKeyBody.parse({ apiKey: '  sk-ant-api03-AbC_123-xyz.abcdef  ' }).apiKey).toBe(
      'sk-ant-api03-AbC_123-xyz.abcdef'
    );
  });

  it('refuses a key that is too short, too long or holds spaces, quotes or other characters', () => {
    for (const apiKey of [
      'short',
      'a'.repeat(201),
      'abcd efgh abcd efgh',
      '"abcdefghabcdefgh"',
      'abcdefgh\nabcdefgh',
    ]) {
      expect(providerKeyBody.safeParse({ apiKey }).success, apiKey).toBe(false);
    }
    expect(providerKeyBody.safeParse({}).success).toBe(false);
  });
});

describe('providerKeyParam', () => {
  it('knows the three providers only', () => {
    expect(providerKeyParam.safeParse('hunter').success).toBe(true);
    expect(providerKeyParam.safeParse('stripe').success).toBe(false);
  });
});

describe('emptyView', () => {
  it('says not set, with nothing to show', () => {
    expect(emptyView('hunter')).toEqual({ provider: 'hunter', isSet: false, last4: null, setBy: null, setAt: null });
  });
});
