import { formatDateTime, formatNumber } from '@leadoko/ui/utils/format';

// An audit entry's details as lines a person reads: dates as dates, numbers with separators.
// Unknown keys still show, with their name made readable, so a new kind of entry never hides anything.

type Fact = { term: string; detail: string };

const LABELS: Record<string, string> = {
  from: 'From',
  to: 'To',
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export function auditFacts(details: Record<string, unknown>): Fact[] {
  return Object.entries(details)
    .filter(([, value]) => value !== null && value !== undefined)
    .map(([key, value]) => ({ term: labelOf(key), detail: valueWords(value) }));
}

function valueWords(value: unknown): string {
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'string') return ISO_DATE.test(value) ? formatDateTime(value) : value;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([inner, innerValue]) => `${labelOf(inner)}: ${valueWords(innerValue)}`)
      .join(', ');
  }
  return String(value);
}

/** "from" → "From"; anything unknown, "providerSplit" → "Provider split". */
function labelOf(key: string): string {
  const known = LABELS[key];
  if (known) return known;
  const words = key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]/g, ' ')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
