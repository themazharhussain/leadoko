import { describe, expect, it } from 'vitest';
import { isReady, nextStatus, type ReadinessInput } from './readiness.js';

const input = (over: Partial<ReadinessInput> = {}): ReadinessInput => ({
  status: 'warming',
  inboxRate7d: 0.9,
  band: 'healthy',
  dnsPassing: true,
  warmupDay: 21,
  ...over,
});

describe('isReady', () => {
  it('needs the records passing, the ramp run, and a measured 85% in the inbox', () => {
    expect(isReady(true, 0.9, 21)).toBe(true);
    expect(isReady(true, 0.85, 21)).toBe(true);
    // Too little mail to judge is not evidence of readiness: it does not promote.
    expect(isReady(true, null, 21)).toBe(false);
    expect(isReady(true, 0.84, 21)).toBe(false);
    expect(isReady(false, 0.99, 21)).toBe(false);
    // Not enough warm-up days yet, however well it is landing.
    expect(isReady(true, 0.99, 20)).toBe(false);
  });
});

describe('nextStatus', () => {
  it('marks a warming inbox ready once records pass, the ramp has run, and a measured 85% lands', () => {
    expect(nextStatus(input())).toBe('ready');
    expect(nextStatus(input({ band: 'watch' }))).toBe('ready');
    expect(nextStatus(input({ dnsPassing: false }))).toBeNull();
    expect(nextStatus(input({ inboxRate7d: 0.8 }))).toBeNull();
    // No evidence yet: a null rate or too few warm-up days never promotes.
    expect(nextStatus(input({ inboxRate7d: null }))).toBeNull();
    expect(nextStatus(input({ warmupDay: 20 }))).toBeNull();
  });

  it('never marks a throttled, quarantined or blocked inbox ready', () => {
    for (const band of ['throttled', 'quarantined', 'blocked'] as const) {
      expect(nextStatus(input({ band }))).toBeNull();
    }
  });

  it('sends a ready inbox back to warming when its records fail, its rate drops or its band turns bad', () => {
    expect(nextStatus(input({ status: 'ready' }))).toBeNull();
    expect(nextStatus(input({ status: 'ready', dnsPassing: false }))).toBe('warming');
    expect(nextStatus(input({ status: 'ready', inboxRate7d: 0.84 }))).toBe('warming');
    expect(nextStatus(input({ status: 'ready', band: 'throttled' }))).toBe('warming');
    expect(nextStatus(input({ status: 'ready', band: 'quarantined' }))).toBe('warming');
  });

  it('keeps a ready inbox ready when the sample thins to null, and ignores warm-up day once ready', () => {
    expect(nextStatus(input({ status: 'ready', inboxRate7d: null }))).toBeNull();
    expect(nextStatus(input({ status: 'ready', warmupDay: 5 }))).toBeNull();
  });

  it('leaves every other status alone', () => {
    for (const status of ['connected', 'ageing', 'testing', 'paused', 'reconnect'] as const) {
      expect(nextStatus(input({ status }))).toBeNull();
    }
  });
});
