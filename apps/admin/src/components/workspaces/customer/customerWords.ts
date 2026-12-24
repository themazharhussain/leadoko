import { formatNumber, formatWhen } from '@leadoko/ui/utils/format';
import type { WorkspaceDetail } from '@/types/types';

const DAY_MS = 86_400_000;

/** "Today, 9:14 AM", "Yesterday", or "Oct 14"; never signed in shows as "Not yet". */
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

/** "3", or "3 · 1 needs help" when an inbox stopped working. */
export function mailboxWords(detail: WorkspaceDetail): string {
  const help = detail.mailboxesNeedingHelp;
  const count = formatNumber(detail.mailboxes);
  return help ? `${count} · ${formatNumber(help)} ${help === 1 ? 'needs' : 'need'} help` : count;
}

/** "Hunter, Anthropic" for the keys set; "None" when the workspace has not added any. */
export function keysWords(detail: WorkspaceDetail): string {
  const names = { hunter: 'Hunter', anthropic: 'Anthropic', millionverifier: 'MillionVerifier' };
  const set = detail.providerKeys.filter((key) => key.isSet).map((key) => names[key.provider]);
  return set.length ? set.join(', ') : 'None';
}
