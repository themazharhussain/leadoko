import { describe, expect, it } from 'vitest';
import { lastFullWeek } from './weekly-summary.service.js';

describe('lastFullWeek', () => {
  it('is the Monday to Sunday before the week now is in', () => {
    // Monday 2 November 2026, 07:00 London.
    const week = lastFullWeek(new Date('2026-11-02T07:00:00Z'), 'Europe/London');
    expect(week).toMatchObject({ start: '2026-10-26', end: '2026-11-01', words: 'October 26 to November 1, 2026' });
    expect(week.endAt.toISOString()).toBe('2026-11-01T23:59:59.000Z');
  });

  it('gives the same week from any day of it, in the workspace timezone', () => {
    expect(lastFullWeek(new Date('2026-11-08T12:00:00Z'), 'Europe/London').start).toBe('2026-10-26');
    // Sunday 23:30 UTC is already Monday in Sydney, so Sydney's "last week" moves on a day earlier.
    expect(lastFullWeek(new Date('2026-11-08T23:30:00Z'), 'Australia/Sydney').start).toBe('2026-11-02');
  });
});
