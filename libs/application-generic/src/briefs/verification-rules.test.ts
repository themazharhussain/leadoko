import { describe, expect, it } from 'vitest';
import { verifyOutcome } from './verification-rules.js';

describe('verifyOutcome', () => {
  it('uses valid, uses risky only when allowed, tries the next person on invalid, holds on unknown', () => {
    expect(verifyOutcome('valid', false)).toBe('use');
    expect(verifyOutcome('risky', false)).toBe('next_person');
    expect(verifyOutcome('risky', true)).toBe('use');
    expect(verifyOutcome('invalid', true)).toBe('next_person');
    expect(verifyOutcome('unknown', true)).toBe('hold');
  });
});
