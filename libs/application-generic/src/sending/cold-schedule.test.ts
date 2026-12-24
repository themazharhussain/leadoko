import { describe, expect, it } from 'vitest';
import {
  campaignWindow,
  FULL_WINDOW,
  followUpDueAt,
  inWindow,
  isWorkingDay,
  nextWorkingMorning,
  planSlots,
  safeWindow,
} from './cold-schedule.js';
import { COLD_GAP_MAX_MS, COLD_GAP_MIN_MS } from './limits.js';

const LONDON = 'Europe/London';
const at = (iso: string) => new Date(iso);

describe('working days and the window', () => {
  it('knows weekends and UK bank holidays', () => {
    expect(isWorkingDay('2026-11-03', LONDON)).toBe(true);
    expect(isWorkingDay('2026-11-07', LONDON)).toBe(false);
    expect(isWorkingDay('2026-12-25', LONDON)).toBe(false);
  });

  it('opens at 08:00 and closes at 18:00 local, through a clock change', () => {
    expect(campaignWindow('2026-11-03', LONDON)).toEqual({
      start: at('2026-11-03T08:00:00Z'),
      end: at('2026-11-03T18:00:00Z'),
    });
    expect(campaignWindow('2026-07-01', LONDON).start).toEqual(at('2026-07-01T07:00:00Z'));
    expect(inWindow(at('2026-11-03T17:59:00Z'), LONDON)).toBe(true);
    expect(inWindow(at('2026-11-03T18:00:00Z'), LONDON)).toBe(false);
  });
});

describe('nextWorkingMorning and followUpDueAt', () => {
  it('moves a weekend or evening due time to the next working morning', () => {
    expect(nextWorkingMorning(at('2026-11-06T19:00:00Z'), LONDON, () => 0)).toEqual(at('2026-11-09T08:00:00Z'));
    expect(nextWorkingMorning(at('2026-11-03T07:00:00Z'), LONDON, () => 0)).toEqual(at('2026-11-03T08:00:00Z'));
  });

  it('keeps the time of day when the due moment falls on a working day inside the window', () => {
    expect(followUpDueAt(at('2026-11-02T10:30:00Z'), 3, LONDON)).toEqual(at('2026-11-05T10:30:00Z'));
    // Wednesday + 3 is Saturday: Monday morning instead.
    expect(followUpDueAt(at('2026-11-04T10:30:00Z'), 3, LONDON)).toEqual(at('2026-11-09T08:00:00Z'));
  });
});

describe('planSlots', () => {
  it('spaces sends at least ten minutes apart with random extra, from now or the last planned send', () => {
    const slots = planSlots({ now: at('2026-11-03T09:00:00Z'), timeZone: LONDON, count: 3, random: () => 0.5 });
    const gap = COLD_GAP_MIN_MS + Math.floor(0.5 * (COLD_GAP_MAX_MS - COLD_GAP_MIN_MS));
    expect(slots).toEqual([
      at('2026-11-03T09:00:00Z'),
      new Date(at('2026-11-03T09:00:00Z').getTime() + gap),
      new Date(at('2026-11-03T09:00:00Z').getTime() + 2 * gap),
    ]);
    const after = planSlots({
      now: at('2026-11-03T09:00:00Z'),
      timeZone: LONDON,
      lastSendAt: at('2026-11-03T08:58:00Z'),
      count: 1,
      random: () => 0,
    });
    expect(after[0]?.getTime()).toBe(at('2026-11-03T08:58:00Z').getTime() + COLD_GAP_MIN_MS);
  });

  it('keeps every campaign email at least ten minutes from the mailbox warm-up emails', () => {
    const slots = planSlots({
      now: at('2026-11-03T09:00:00Z'),
      timeZone: LONDON,
      busy: [at('2026-11-03T09:03:00Z'), at('2026-11-03T09:14:00Z')],
      count: 2,
      random: () => 0,
    });
    // 09:00 is 3 minutes before a warm-up email, so it moves to 09:13; that is 1 minute before the next, so 09:24.
    expect(slots[0]).toEqual(at('2026-11-03T09:24:00Z'));
    expect(slots[1]).toEqual(at('2026-11-03T09:34:00Z'));
    const warmup = [at('2026-11-03T09:03:00Z'), at('2026-11-03T09:14:00Z')];
    for (const slot of slots) {
      for (const taken of warmup)
        expect(Math.abs(slot.getTime() - taken.getTime())).toBeGreaterThanOrEqual(COLD_GAP_MIN_MS);
    }
  });

  it('plans nothing on a weekend, before the window opens nothing before 08:00, and stops when the window closes', () => {
    expect(planSlots({ now: at('2026-11-07T10:00:00Z'), timeZone: LONDON, count: 5 })).toEqual([]);
    expect(planSlots({ now: at('2026-11-03T05:00:00Z'), timeZone: LONDON, count: 1 })[0]).toEqual(
      at('2026-11-03T08:00:00Z')
    );
    expect(planSlots({ now: at('2026-11-03T17:55:00Z'), timeZone: LONDON, count: 5 })).toHaveLength(1);
  });
});

describe('a campaign’s own window', () => {
  const window = { days: [2, 4], fromHour: 9, untilHour: 17 };

  it('only ever narrows the full window: wider days or hours are clamped back', () => {
    expect(safeWindow(undefined)).toEqual(FULL_WINDOW);
    expect(safeWindow({ days: [0, 1, 6], fromHour: 6, untilHour: 22 })).toEqual({
      days: [1],
      fromHour: 8,
      untilHour: 18,
    });
    expect(safeWindow({ days: [6], fromHour: 17, untilHour: 17 })).toEqual({
      days: [1, 2, 3, 4, 5],
      fromHour: 17,
      untilHour: 18,
    });
  });

  it('leaves out the days the campaign does not send on', () => {
    expect(isWorkingDay('2026-11-03', LONDON, window)).toBe(true);
    expect(isWorkingDay('2026-11-04', LONDON, window)).toBe(false);
    expect(nextWorkingMorning(at('2026-11-03T20:00:00Z'), LONDON, () => 0, window)).toEqual(at('2026-11-05T09:00:00Z'));
  });

  it('opens and closes at the campaign’s hours, and moves a follow-up outside them', () => {
    expect(campaignWindow('2026-11-03', LONDON, window)).toEqual({
      start: at('2026-11-03T09:00:00Z'),
      end: at('2026-11-03T17:00:00Z'),
    });
    expect(inWindow(at('2026-11-03T08:30:00Z'), LONDON, window)).toBe(false);
    expect(inWindow(at('2026-11-03T08:30:00Z'), LONDON)).toBe(true);
    expect(followUpDueAt(at('2026-11-02T17:30:00Z'), 1, LONDON, window)).toEqual(at('2026-11-05T09:00:00Z'));
  });

  it('plans no slot before the campaign’s start or after its end', () => {
    const slots = planSlots({ now: at('2026-11-03T08:00:00Z'), timeZone: LONDON, count: 100, random: () => 0, window });
    expect(slots[0]).toEqual(at('2026-11-03T09:00:00Z'));
    expect(slots.at(-1)?.getTime()).toBeLessThan(at('2026-11-03T17:00:00Z').getTime());
    expect(planSlots({ now: at('2026-11-04T10:00:00Z'), timeZone: LONDON, count: 3, window })).toEqual([]);
  });
});
