/**
 * Every number, money amount, percentage and date string on screen comes from
 * here, so the whole app formats the same way (US English).
 */

const LOCALE = 'en-US';

export function formatNumber(value: number): string {
  return value.toLocaleString(LOCALE);
}

/** "$99", "$1,299". Whole units only, used for plan prices. */
export function formatPrice(symbol: string, amount: number): string {
  return `${symbol}${formatNumber(amount)}`;
}

/** "$99.00". Used where a bill-style amount is expected. */
export function formatPriceExact(symbol: string, amount: number): string {
  return `${symbol}${amount.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Price per single unit in minor units: "9.9¢", "12¢". */
export function formatPerUnit(total: number, units: number, minorUnit: string): string {
  const minor = (total / units) * 100;
  const shown = minor < 10 ? minor.toFixed(1) : String(Math.round(minor));

  return `${shown}${minorUnit}`;
}

/** Leadoko charges in US dollars. An old account with another code still prints, with the code as its prefix. */
const CURRENCY_SYMBOL: Record<string, string> = { USD: '$' };

/** Money from minor units (cents): 9900 → "$99", 9480 → "$94.80". */
export function formatMoney(minor: number, currency = 'USD'): string {
  const major = minor / 100;
  const code = currency.toUpperCase();
  const symbol = CURRENCY_SYMBOL[code] ?? `${code} `;
  const sign = major < 0 ? '-' : '';
  const digits = Math.abs(major).toLocaleString(LOCALE, {
    minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
    maximumFractionDigits: 2,
  });

  return `${sign}${symbol}${digits}`;
}

/** "Wed, Oct 14, 2026" from an ISO date string. */
export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(LOCALE, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** "Oct 14, 9:42 AM" from an ISO date-time string. */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/** "9:42 AM" from an ISO date-time string. */
export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit' });
}

/** A rate already in percent: 2.4 → "2.4%", 0.125 → "0.13%". */
export function formatRate(percent: number): string {
  return `${percent.toLocaleString(LOCALE, { maximumFractionDigits: 2 })}%`;
}

/** "58%", or an en dash when there is nothing to divide by. */
export function formatPercent(part: number, whole: number): string {
  if (!whole) return '–';

  return `${Math.round((part / whole) * 100)}%`;
}

/**
 * When something arrived, the way people say it: "Today, 9:14 AM", "Yesterday",
 * "Monday", then "Last week" / "Oct 14". Call only in the browser (it reads the clock).
 */
export function formatWhen(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const daysAgo = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  const time = date.toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit' });

  if (daysAgo <= 0) return `Today, ${time}`;
  if (daysAgo === 1) return 'Yesterday';
  if (daysAgo < 7) return date.toLocaleDateString(LOCALE, { weekday: 'long' });
  if (daysAgo < 14) return 'Last week';
  return date.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' });
}

/** "October 2026" from an ISO date string. */
export function formatMonth(iso: string): string {
  return new Date(iso).toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' });
}

/** "November 1, 2026" */
export function formatLongDate(date: Date): string {
  return date.toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });
}

/** "Hannah Price" → "HP" */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** "sam taylor-reid" → "Sam Taylor-Reid": the first letter of each part goes up; the rest is left as typed (McDonald). */
export function capitalizeName(name: string): string {
  return name.replace(/(^|[\s-])(\p{Ll})/gu, (_match, before: string, letter: string) => before + letter.toUpperCase());
}

/** "Hannah Price" → "Hannah" */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

/** "12" in "12 in 100 replied": a whole-number share out of 100, or 0 when there is nothing to divide by. */
export function formatPer100(part: number, whole: number): string {
  return whole ? String(Math.round((part / whole) * 100)) : '0';
}

/** "Good morning", "Good afternoon" or "Good evening". Call only in the browser (it reads the clock). */
export function formatGreeting(now = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  return hour < 18 ? 'Good afternoon' : 'Good evening';
}
