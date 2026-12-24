import { formatMoney, formatNumber, formatShortDate, formatWhen } from '@leadoko/ui/utils/format';
import type { WorkspaceDetail } from '../../data/types';

const DAY_MS = 86_400_000;

export function planWords(detail: WorkspaceDetail): string {
  if (!detail.plan) return 'No plan';
  const emails = `${formatNumber(detail.plan.emailsPerMonth)} emails`;
  return detail.plan.onTrial ? `Free trial, ${emails}` : `${emails} a month`;
}

export function usageWords(detail: WorkspaceDetail): string {
  const { used, allowance } = detail.usage;
  const share = allowance ? Math.round((used / allowance) * 100) : 0;
  return `${formatNumber(used)} (${share}%)`;
}

/** "Today, 9:14am", "Yesterday", or "14 Oct"; never signed in shows as "Not yet". */
export function signInWords(at: string | null): string {
  return at ? formatWhen(at) : 'Not yet';
}

/** "joined 44 days ago", as the admin design writes it. Counted in calendar days, like the last sign-in. */
export function joinedWords(createdAt: string, now = new Date()): string {
  const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(new Date(createdAt))) / DAY_MS);
  if (days < 1) return 'joined today';
  if (days === 1) return 'joined yesterday';
  return `joined ${formatNumber(days)} days ago`;
}

/** "£999 a month, next payment 4 Dec", or what went wrong; null on a trial. */
export function paymentWords(detail: WorkspaceDetail): string | null {
  const billing = detail.billing;
  if (!billing) return null;
  if (billing.owing) return 'Payment failed, not paid yet';
  const price = `${formatMoney(billing.amountMinor, billing.currency.toUpperCase())} a month`;
  if (billing.endsAt) return `${price}, ends ${formatShortDate(billing.endsAt)}`;
  return billing.renewsAt ? `${price}, next payment ${formatShortDate(billing.renewsAt)}` : price;
}

/** "3", or "3 · 1 needs help" when an inbox stopped working. */
export function mailboxWords(detail: WorkspaceDetail): string {
  const help = detail.mailboxesNeedingHelp;
  const count = formatNumber(detail.mailboxes);
  return help ? `${count} · ${formatNumber(help)} ${help === 1 ? 'needs' : 'need'} help` : count;
}
