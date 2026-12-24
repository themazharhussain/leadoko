import { describe, expect, it } from 'vitest';
import { daysBefore, periodStarts, todayIn } from './periods.js';

describe('periodStarts', () => {
  it('starts the week on Monday and the month on the 1st', () => {
    expect(periodStarts('2026-11-05')).toEqual({
      today: '2026-11-05',
      weekStart: '2026-11-02',
      monthStart: '2026-11-01',
    });
  });

  it('keeps a Monday as its own week start and puts Sunday at the end of its week', () => {
    expect(periodStarts('2026-11-02').weekStart).toBe('2026-11-02');
    expect(periodStarts('2026-11-08').weekStart).toBe('2026-11-02');
  });

  it('lets a week start in the previous month', () => {
    expect(periodStarts('2026-11-01')).toEqual({
      today: '2026-11-01',
      weekStart: '2026-10-26',
      monthStart: '2026-11-01',
    });
  });
});

describe('todayIn', () => {
  it("is the workspace's own date, not the server's", () => {
    const lateEvening = new Date('2026-11-02T23:30:00Z');
    expect(todayIn('Europe/London', lateEvening)).toBe('2026-11-02');
    expect(todayIn('Australia/Sydney', lateEvening)).toBe('2026-11-03');
  });
});

describe('daysBefore', () => {
  it('gives an inclusive window start', () => {
    expect(daysBefore('2026-11-05', 1)).toBe('2026-11-05');
    expect(daysBefore('2026-11-05', 7)).toBe('2026-10-30');
  });
});
