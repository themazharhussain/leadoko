import { describe, expect, it } from 'vitest';
import { RAMP_ABSOLUTE_MAX, RAMP_CEILING, RAMP_START } from '../shared/pattern-limits.js';
import { dailyTarget, mailboxRamp, type TargetInput } from './ramp.js';

const ids = Array.from({ length: 300 }, (_, i) => `mailbox-${i}`);
const tuesday = { key: '2026-11-03', weekday: 2 };
const base = (over: Partial<TargetInput> = {}): TargetInput => ({
  mailboxId: 'm1',
  day: tuesday,
  rampDays: 0,
  slowed: false,
  sendingCampaigns: false,
  seedsAvailable: 100,
  ...over,
});
/** The average target over many mailboxes, which smooths out each one's own dice. */
const average = (over: Partial<TargetInput>) =>
  ids.reduce((sum, mailboxId) => sum + dailyTarget(base({ mailboxId, ...over })), 0) / ids.length;

describe('mailboxRamp', () => {
  it('gives each mailbox its own start, speed and ceiling', () => {
    const ramps = ids.map(mailboxRamp);
    for (const r of ramps) {
      expect(r.start).toBeGreaterThanOrEqual(RAMP_START[0]);
      expect(r.start).toBeLessThanOrEqual(RAMP_START[1]);
      expect(r.ceiling).toBeGreaterThanOrEqual(RAMP_CEILING[0]);
      expect(r.ceiling).toBeLessThanOrEqual(RAMP_CEILING[1]);
    }
    expect(new Set(ramps.map((r) => r.ceiling)).size).toBeGreaterThan(12);
    expect(new Set(ramps.map((r) => r.step.toFixed(2))).size).toBeGreaterThan(100);
  });
});

describe('dailyTarget', () => {
  it('grows from the start towards the ceiling and stays there', () => {
    expect(average({ rampDays: 0 })).toBeLessThan(5);
    expect(average({ rampDays: 10 })).toBeGreaterThan(average({ rampDays: 3 }));
    expect(average({ rampDays: 60 })).toBeCloseTo(average({ rampDays: 90 }), 0);
    for (const mailboxId of ids) {
      const ceiling = mailboxRamp(mailboxId).ceiling;
      expect(dailyTarget(base({ mailboxId, rampDays: 200 }))).toBeLessThanOrEqual(Math.round(ceiling * 1.25 + 1));
    }
  });

  it('does not move in lockstep: mailboxes on the same day have many different targets', () => {
    const targets = ids.map((mailboxId) => dailyTarget(base({ mailboxId, rampDays: 8 })));
    expect(new Set(targets).size).toBeGreaterThan(10);
  });

  it('is busier on Mondays and quieter on Fridays', () => {
    const monday = average({ rampDays: 30, day: { key: '2026-11-02', weekday: 1 } });
    const friday = average({ rampDays: 30, day: { key: '2026-11-06', weekday: 5 } });
    expect(monday).toBeGreaterThan(friday * 1.2);
  });

  it('cuts by half when slowed', () => {
    const normal = average({ rampDays: 30 });
    expect(average({ rampDays: 30, slowed: true })).toBeCloseTo(normal * 0.5, -0.5);
  });

  it('runs lower once campaigns are sending', () => {
    expect(average({ rampDays: 60, sendingCampaigns: true })).toBeLessThan(average({ rampDays: 60 }));
  });

  it('never goes above the seeds available or the absolute maximum, and sends at least one', () => {
    expect(dailyTarget(base({ rampDays: 100, seedsAvailable: 3 }))).toBeLessThanOrEqual(3);
    for (const mailboxId of ids) {
      expect(dailyTarget(base({ mailboxId, rampDays: 500 }))).toBeLessThanOrEqual(RAMP_ABSOLUTE_MAX);
      expect(dailyTarget(base({ mailboxId, slowed: true }))).toBeGreaterThanOrEqual(1);
    }
    expect(dailyTarget(base({ seedsAvailable: 0 }))).toBe(0);
  });

  it('is the same when worked out twice', () => {
    expect(dailyTarget(base({ rampDays: 9 }))).toBe(dailyTarget(base({ rampDays: 9 })));
  });
});
