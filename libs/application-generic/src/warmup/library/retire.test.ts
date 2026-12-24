import { describe, expect, it } from 'vitest';
import { shouldRetire } from './retire.js';

describe('shouldRetire', () => {
  it('retires only with enough sends, enough spam landings and a high enough spam rate', () => {
    expect(shouldRetire({ sends: 20, spam: 3 })).toBe(true);
    expect(shouldRetire({ sends: 40, spam: 6 })).toBe(true);
    // Too few sends to judge, however bad.
    expect(shouldRetire({ sends: 19, spam: 10 })).toBe(false);
    // Two spam landings are not a pattern.
    expect(shouldRetire({ sends: 20, spam: 2 })).toBe(false);
    // Three landings among many sends is under 15%.
    expect(shouldRetire({ sends: 21, spam: 3 })).toBe(false);
  });
});
