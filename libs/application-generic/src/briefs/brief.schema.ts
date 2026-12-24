// on: runs every working morning. paused: by the customer, or by us with pausedReason (monthly limit, no campaign).
// dry: every slice is done and nothing new came for days; the customer was asked to widen it.
export const BRIEF_STATUSES = ['on', 'paused', 'dry'] as const;
export type BriefStatus = (typeof BRIEF_STATUSES)[number];

export const PAUSED_REASONS = ['customer', 'monthly_limit', 'no_campaign'] as const;
export type PausedReason = (typeof PAUSED_REASONS)[number];
