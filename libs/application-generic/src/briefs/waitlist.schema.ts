// waiting: scored and ready to be taken. taken: a morning pick spent a credit on it. skipped: taken but nobody
// usable was found (the credit is refunded when Hunter had nobody, kept when every address failed checking).
export const WAITLIST_STATUSES = ['waiting', 'taken', 'skipped'] as const;
export type WaitlistStatus = (typeof WAITLIST_STATUSES)[number];
