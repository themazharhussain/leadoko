import { describe, expect, it } from 'vitest';
import { OPEN_AUTO_WITHIN_MS } from '../sending/limits.js';
import { openKind } from './open-kind.js';

const SENT = new Date('2026-11-03T10:00:00Z');

describe('open kind', () => {
  it('labels an open within a minute of sending, or before the send was confirmed, as a machine', () => {
    expect(openKind(SENT, new Date(SENT.getTime() + 5_000))).toBe('auto');
    expect(openKind(SENT, new Date(SENT.getTime() + OPEN_AUTO_WITHIN_MS - 1))).toBe('auto');
    expect(openKind(undefined, new Date(SENT.getTime() + 3_600_000))).toBe('auto');
    expect(openKind(SENT, new Date(SENT.getTime() + OPEN_AUTO_WITHIN_MS))).toBe('person');
    expect(openKind(SENT, new Date(SENT.getTime() + 3_600_000))).toBe('person');
  });
});
