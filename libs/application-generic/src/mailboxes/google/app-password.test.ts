import { describe, expect, it } from 'vitest';
import { normalizeAppPassword } from './app-password.js';

describe('normalizeAppPassword', () => {
  it('accepts the way Google shows it, with spaces, and in capitals', () => {
    expect(normalizeAppPassword('abcd efgh ijkl mnop')).toBe('abcdefghijklmnop');
    expect(normalizeAppPassword('ABCDEFGHIJKLMNOP')).toBe('abcdefghijklmnop');
  });

  it('refuses anything that is not 16 letters, such as a normal password', () => {
    expect(normalizeAppPassword('MyGooglePassword1!')).toBeNull();
    expect(normalizeAppPassword('abcd efgh ijkl')).toBeNull();
    expect(normalizeAppPassword('abcd1234efgh5678')).toBeNull();
  });
});
