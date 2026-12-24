import { describe, expect, it } from 'vitest';
import { mailboxRamp } from '../warmup/plan/ramp.js';
import { daysToCeiling, fullVolumeDay, workingDaysAfter } from './full-volume.js';

// 2026-11-02 is a Monday.
const MONDAY = '2026-11-02';
const FRIDAY = '2026-11-06';

describe('workingDaysAfter', () => {
  it('counts weekdays only', () => {
    expect(workingDaysAfter(MONDAY, 0)).toBe(MONDAY);
    expect(workingDaysAfter(MONDAY, 4)).toBe(FRIDAY);
    expect(workingDaysAfter(MONDAY, 5)).toBe('2026-11-09');
    expect(workingDaysAfter(FRIDAY, 1)).toBe('2026-11-09');
  });

  it('rounds a fraction of a day up and never goes backwards', () => {
    expect(workingDaysAfter(MONDAY, 0.2)).toBe('2026-11-03');
    expect(workingDaysAfter(MONDAY, -3)).toBe(MONDAY);
  });
});

describe('daysToCeiling', () => {
  it("is the mailbox's own ramp length less the days done, never below zero", () => {
    const ramp = mailboxRamp('box-1');
    const whole = Math.ceil((ramp.ceiling - ramp.start) / ramp.step);
    expect(daysToCeiling('box-1', 0)).toBe(whole);
    expect(daysToCeiling('box-1', whole + 5)).toBe(0);
  });
});

describe('fullVolumeDay', () => {
  it("is the end of the inbox's own ramp, in working days", () => {
    const day = fullVolumeDay({ mailboxId: 'box-1', status: 'warming', rampDays: 0, today: MONDAY });
    expect(day).toBe(workingDaysAfter(MONDAY, daysToCeiling('box-1', 0)));
  });

  it('is today once the ramp is behind it', () => {
    expect(fullVolumeDay({ mailboxId: 'box-1', status: 'warming', rampDays: 40, today: MONDAY })).toBe(MONDAY);
  });

  it.each(['ready', 'connected', 'testing', 'ageing', 'paused', 'reconnect'] as const)(
    'says nothing for a %s inbox',
    (status) => {
      expect(fullVolumeDay({ mailboxId: 'box-1', status, rampDays: 3, today: MONDAY })).toBeNull();
    }
  );
});
