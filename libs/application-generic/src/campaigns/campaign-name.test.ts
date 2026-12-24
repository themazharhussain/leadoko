import { describe, expect, it } from 'vitest';
import { firstFreeName, nameKeyOf } from './campaign-name.js';

describe('campaign names', () => {
  it('compares names without case or extra spaces', () => {
    expect(nameKeyOf('  Dorset   Salons ')).toBe(nameKeyOf('dorset salons'));
  });

  it('keeps a free name, and numbers a taken one with the first free number', () => {
    expect(firstFreeName('Dorset salons', new Set())).toBe('Dorset salons');
    const taken = new Set(['dorset salons', 'dorset salons (2)']);
    expect(firstFreeName('Dorset Salons', taken)).toBe('Dorset Salons (3)');
  });
});
