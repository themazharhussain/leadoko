// waiting: scored and ready to be taken. taken: a morning pick searched it. skipped: taken but nobody
// usable was found.
export const WAITLIST_STATUSES = ['waiting', 'taken', 'skipped'] as const;
export type WaitlistStatus = (typeof WAITLIST_STATUSES)[number];
