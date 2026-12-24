// UK bank holidays (England and Wales), from https://www.gov.uk/bank-holidays.json. Nobody sends work email on them,
// so warm-up does not either. Add the next year before December; a year missing here simply has none.

const ENGLAND_AND_WALES = new Set([
  '2026-01-01',
  '2026-04-03',
  '2026-04-06',
  '2026-05-04',
  '2026-05-25',
  '2026-08-31',
  '2026-12-25',
  '2026-12-28',
  '2027-01-01',
  '2027-03-26',
  '2027-03-29',
  '2027-05-03',
  '2027-05-31',
  '2027-08-30',
  '2027-12-27',
  '2027-12-28',
]);

/** True on a UK bank holiday, for a mailbox in a UK timezone; other countries' holidays are not known yet. */
export function isBankHoliday(dayKey: string, timeZone: string): boolean {
  return timeZone === 'Europe/London' && ENGLAND_AND_WALES.has(dayKey);
}
