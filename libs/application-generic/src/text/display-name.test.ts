import { describe, expect, it } from 'vitest';
import { cleanDisplayName, displayNameOrFallback, normalizeDisplayName } from './display-name.js';

describe('normalizeDisplayName', () => {
  it('keeps ordinary names, including accents and apostrophes', () => {
    expect(normalizeDisplayName('  Siobhán   O’Neill ', 'person')).toBe('Siobhán O’Neill');
    expect(normalizeDisplayName('Brackenfield Tech Ltd', 'workspace')).toBe('Brackenfield Tech Ltd');
  });

  it('refuses anything a mail client would turn into a link', () => {
    for (const name of [
      'acme.com',
      'Visit www.example',
      'anna@acme.co.uk',
      'https://x',
      '10.0.0.1',
      'pay.example.co.uk',
    ]) {
      expect(normalizeDisplayName(name, 'person'), name).toBeNull();
    }
  });

  it('catches look-alike dots by folding them first', () => {
    expect(normalizeDisplayName('acme．com', 'person')).toBeNull();
  });

  it('removes invisible and direction-changing characters', () => {
    expect(normalizeDisplayName('Anna‮​Smith', 'person')).toBe('AnnaSmith');
  });

  it('refuses markup, stacked marks, empty and over-long names', () => {
    expect(normalizeDisplayName('<b>Anna</b>', 'person')).toBeNull();
    expect(normalizeDisplayName('Aná́́', 'person')).toBeNull();
    expect(normalizeDisplayName('   ', 'person')).toBeNull();
    expect(normalizeDisplayName('a'.repeat(81), 'person')).toBeNull();
  });
});

describe('cleanDisplayName', () => {
  it('explains a refusal in words the person can act on', () => {
    expect(() => cleanDisplayName('acme.com', 'workspace')).toThrow('without web or email addresses');
    expect(() => cleanDisplayName('see https://x', 'reason')).toThrow('Use a reason of up to 300');
  });

  it('allows a longer support reason than a name', () => {
    expect(normalizeDisplayName(`Customer asked us to check their inbox ${'x'.repeat(200)}`, 'reason')).toBeTruthy();
    expect(normalizeDisplayName('x'.repeat(301), 'reason')).toBeNull();
  });
});

describe('displayNameOrFallback', () => {
  it('uses the fallback instead of refusing', () => {
    expect(displayNameOrFallback('Visit evil.com', 'person', 'anna')).toBe('anna');
    expect(displayNameOrFallback(undefined, 'person', 'anna')).toBe('anna');
  });
});
