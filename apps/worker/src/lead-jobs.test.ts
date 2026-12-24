import { localDay } from '@leadoko/application-generic/warmup/shared/local-time';
import { describe, expect, it } from 'vitest';
import { morningDue } from './lead-jobs.js';

const london = 'Europe/London';
const at = (iso: string) => new Date(iso);

describe('morningDue', () => {
  it('is due from 08:00 local time on a working day, once per day', () => {
    const early = at('2026-11-03T07:45:00Z');
    const later = at('2026-11-03T08:10:00Z');
    expect(morningDue(localDay(early, london), early, undefined, london)).toBe(false);
    expect(morningDue(localDay(later, london), later, undefined, london)).toBe(true);
    expect(morningDue(localDay(later, london), later, '2026-11-03', london)).toBe(false);
  });

  it('skips weekends and UK bank holidays, and follows the workspace timezone', () => {
    const saturday = at('2026-11-07T10:00:00Z');
    expect(morningDue(localDay(saturday, london), saturday, undefined, london)).toBe(false);
    const christmas = at('2026-12-25T10:00:00Z');
    expect(morningDue(localDay(christmas, london), christmas, undefined, london)).toBe(false);
    // 08:30 in Sydney is still the evening before in London.
    const sydney = 'Australia/Sydney';
    const sydneyMorning = at('2026-11-02T21:30:00Z');
    expect(morningDue(localDay(sydneyMorning, sydney), sydneyMorning, undefined, sydney)).toBe(true);
    expect(morningDue(localDay(sydneyMorning, london), sydneyMorning, undefined, london)).toBe(true);
  });
});
