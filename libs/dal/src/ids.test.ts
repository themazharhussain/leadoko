import { describe, expect, it } from 'vitest';
import { idTime, isId, newId } from './ids.js';

describe('ids', () => {
  it('makes UUIDv7 ids that sort by time', () => {
    const first = newId(Date.UTC(2026, 0, 1));
    const second = newId(Date.UTC(2026, 0, 2));
    expect(isId(first)).toBe(true);
    expect(first[14]).toBe('7');
    expect(first < second).toBe(true);
    expect(idTime(first).toISOString()).toBe('2026-01-01T00:00:00.000Z');
  });

  it('refuses what is not an id', () => {
    expect(isId('507f1f77bcf86cd799439011')).toBe(false);
    expect(isId(undefined)).toBe(false);
    expect(isId(`${newId()}x`)).toBe(false);
  });
});
