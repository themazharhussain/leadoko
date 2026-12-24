import { describe, expect, it } from 'vitest';
import { holdsLease } from './lease.js';

const now = new Date('2026-11-02T09:00:00Z');

describe('holdsLease', () => {
  const lease = { leaseNode: 'engine-1', leaseUntil: new Date('2026-11-02T09:01:00Z') };

  it('is true for the owner before expiry', () => {
    expect(holdsLease(lease, 'engine-1', now)).toBe(true);
  });

  it('is false for another engine', () => {
    expect(holdsLease(lease, 'engine-2', now)).toBe(false);
  });

  it('is false once expired, even for the owner', () => {
    expect(holdsLease(lease, 'engine-1', new Date('2026-11-02T09:01:00Z'))).toBe(false);
  });

  it('is false with no lease', () => {
    expect(holdsLease({ leaseNode: null, leaseUntil: null }, 'engine-1', now)).toBe(false);
  });
});
