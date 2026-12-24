import { describe, expect, it } from 'vitest';
import { businessOf, parseDoNotContactValue, stemOf } from './do-not-contact-value.js';

describe('parseDoNotContactValue', () => {
  it('reads an address, with mailto: and angle brackets stripped and the case folded', () => {
    expect(parseDoNotContactValue(' mailto:<Jane@Acme.com> ')).toEqual({ value: 'jane@acme.com', kind: 'email' });
  });

  it('reads a website from a full link', () => {
    expect(parseDoNotContactValue('https://www.Acme.com/about?x=1')).toEqual({ value: 'acme.com', kind: 'domain' });
  });

  it('refuses words that are neither', () => {
    expect(parseDoNotContactValue('Jane Smith')).toBeNull();
    expect(parseDoNotContactValue('not an email@')).toBeNull();
    expect(parseDoNotContactValue('')).toBeNull();
  });
});

describe('businessOf', () => {
  it('takes the domain from an address and keeps a website as it is', () => {
    expect(businessOf('jane@acme.com')).toBe('acme.com');
    expect(businessOf('www.bolt.co.uk')).toBe('bolt.co.uk');
    expect(businessOf('nothing')).toBeNull();
  });
});

describe('stemOf', () => {
  it('uses the local part of an address and the first label of a domain', () => {
    expect(stemOf({ value: 'sam@acme.com', kind: 'email' })).toBe('sam');
    expect(stemOf({ value: 'acme.co.uk', kind: 'domain' })).toBe('acme');
  });
});
