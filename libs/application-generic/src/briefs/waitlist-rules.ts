import type { DiscoveredCompany } from '../providers/hunter/hunter-api.js';
import { DISCOVER_OFFSET_MAX, DISCOVER_PAGE_SIZE } from '../providers/limits.js';
import { WAITLIST_DEPTH_DAYS, WAITLIST_MIN_TARGET, WIDEN_AFTER_MS } from './limits.js';

// The rules of filling the waiting list (outreach.md §5), pure so they are tested without Hunter.

/** How many companies a brief keeps waiting: 3 days of its need, never under a small floor. */
export function waitlistTarget(dailyNeed: number): number {
  return Math.max(WAITLIST_MIN_TARGET, dailyNeed * WAITLIST_DEPTH_DAYS);
}

/** outreach.md §5: filled whenever the list drops below 3 times its daily need. */
export function needsFilling(waiting: number, dailyNeed: number): boolean {
  return waiting < waitlistTarget(dailyNeed);
}

export type SkipReason =
  | 'no_personal_emails'
  | 'already_listed'
  | 'already_contacted'
  | 'do_not_email'
  | 'no_emails_known';

export type SkipContext = {
  // Domains already on any of this customer's waiting lists, or already picked for them.
  listedDomains: Set<string>;
  contactedDomains: Set<string>;
  // The customer's do-not-email domains.
  blockedDomains: Set<string>;
  // Domains the shared store knows Hunter has nobody for.
  emptyDomains: Set<string>;
};

/** Why a found company is not added, or null to add it. The free Hunter counts spare a paid search (§5). */
export function skipReason(company: DiscoveredCompany, context: SkipContext): SkipReason | null {
  if (context.blockedDomains.has(company.domain)) return 'do_not_email';
  if (context.contactedDomains.has(company.domain)) return 'already_contacted';
  if (context.listedDomains.has(company.domain)) return 'already_listed';
  if (context.emptyDomains.has(company.domain)) return 'no_emails_known';
  if (company.personalEmails <= 0) return 'no_personal_emails';
  return null;
}

/** The offset after a page, or null when the slice is used up (a short page, or Hunter's offset ceiling). */
export function nextOffset(offset: number, pageSize: number): number | null {
  if (pageSize < DISCOVER_PAGE_SIZE) return null;
  const next = offset + pageSize;
  return next >= DISCOVER_OFFSET_MAX ? null : next;
}

/** outreach.md §5: nothing new for 3 days in a row, and no notice sent since, so the customer is told once. */
export function shouldSendWidenNotice(input: {
  lastNewCompanyAt?: Date;
  createdAt: Date;
  widenNoticeSentAt?: Date;
  now: Date;
}): boolean {
  const lastNew = input.lastNewCompanyAt ?? input.createdAt;
  if (input.now.getTime() - lastNew.getTime() < WIDEN_AFTER_MS) return false;
  return !input.widenNoticeSentAt || input.widenNoticeSentAt < lastNew;
}
