import { formatDateTime, formatMoney, formatNumber } from '@leadoko/ui/utils/format';

// An audit entry's details as lines a person reads: dates as dates, cents as money, a plan as "2,500 emails, $179.00".
// Unknown keys still show, with their name made readable, so a new kind of entry never hides anything.

type Fact = { term: string; detail: string };

const LABELS: Record<string, string> = {
  endsAt: 'Ends',
  startsAt: 'Starts',
  amountMinor: 'Amount',
  emails: 'Emails',
  from: 'From',
  to: 'To',
  number: 'Invoice',
  brand: 'Card',
  last4: 'Card ending',
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export function auditFacts(details: Record<string, unknown>): Fact[] {
  const currency = typeof details.currency === 'string' ? details.currency.toUpperCase() : 'USD';
  return Object.entries(details)
    .filter(([key, value]) => key !== 'currency' && value !== null && value !== undefined)
    .map(([key, value]) => ({ term: labelOf(key), detail: valueWords(key, value, currency) }));
}

function valueWords(key: string, value: unknown, currency: string): string {
  if (key.endsWith('Minor') && typeof value === 'number') return formatMoney(value, currency);
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'string') return ISO_DATE.test(value) ? formatDateTime(value) : value;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (isPlan(value)) return `${formatNumber(value.emails)} emails, ${formatMoney(value.amountMinor, currency)}`;
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([inner, innerValue]) => `${labelOf(inner)}: ${valueWords(inner, innerValue, currency)}`)
      .join(', ');
  }
  return String(value);
}

function isPlan(value: unknown): value is { emails: number; amountMinor: number } {
  const plan = value as { emails?: unknown; amountMinor?: unknown } | null;
  return typeof plan?.emails === 'number' && typeof plan.amountMinor === 'number';
}

/** "endsAt" → "Ends"; anything unknown, "providerSplit" → "Provider split". */
function labelOf(key: string): string {
  const known = LABELS[key];
  if (known) return known;
  const words = key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]/g, ' ')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
