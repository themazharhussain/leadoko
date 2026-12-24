import { describe, expect, it } from 'vitest';
import { type WeeklyFacts, weeklyReportValues } from './weekly-report-values.js';

const facts: WeeklyFacts = {
  sent: 200,
  sentLastWeek: 100,
  bounced: 4,
  opened: 49,
  replies: 10,
  waiting: 3,
  unsubscribed: 1,
  outOfOffice: 2,
  waitingPeople: [],
  campaigns: [],
  usage: { used: 642, allowance: 1000, resetDate: 'December 1, 2026' },
};
const person = { firstName: 'Anna', weekStart: 'Oct 26, 2026', weekEnd: 'Nov 1, 2026', preferencesUrl: 'https://x' };

describe('weeklyReportValues', () => {
  it('works delivered and every rate out from the counts', () => {
    const values = weeklyReportValues(facts, person);

    expect(values).toMatchObject({
      sent_change: '+100%',
      delivered: '196',
      delivered_rate: '98',
      open_rate: '25',
      reply_rate: '5.1',
      bounce_rate: '2',
      usage_percent: '64',
    });
  });

  it('never divides by zero, and calls a first sending week new', () => {
    const quiet = weeklyReportValues({ ...facts, sent: 0, sentLastWeek: 0, bounced: 0, opened: 0, replies: 0 }, person);
    expect(quiet).toMatchObject({ delivered_rate: '0', open_rate: '0', sent_change: '0%' });
    expect(weeklyReportValues({ ...facts, sentLastWeek: 0 }, person).sent_change).toBe('new');
  });
});
