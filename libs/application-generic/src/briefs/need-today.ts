import { DAILY_SEARCH_CAP } from './limits.js';

// How many new people to find today (outreach.md §6 and §8), pure. The allowance service does the atomic part.

export type NeedInput = {
  // New-email slots across the workspace's ready inboxes today (docs/campaigns.md, cold-limits newContactsPerDay).
  readySlots: number;
  // Emails left in the month's allowance; a new person is only worth finding while one remains.
  emailsLeft: number;
  // Company searches already started today, against the daily search cap.
  searchesToday: number;
  dailyCap?: number;
};

/** outreach.md §6: need today = ready slots, capped by the emails left this month and the daily search cap. */
export function needToday(input: NeedInput): number {
  const cap = input.dailyCap ?? DAILY_SEARCH_CAP;
  return Math.max(0, Math.min(input.readySlots, input.emailsLeft, cap - input.searchesToday));
}
