export const SUPPRESSION_KINDS = ['email', 'domain'] as const;
export type SuppressionKind = (typeof SUPPRESSION_KINDS)[number];

export const SUPPRESSION_REASONS = ['unsubscribe', 'bounce', 'no_thanks', 'manual', 'partner'] as const;
export type SuppressionReason = (typeof SUPPRESSION_REASONS)[number];
