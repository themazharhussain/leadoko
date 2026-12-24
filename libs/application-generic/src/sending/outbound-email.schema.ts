export const OUTBOUND_PURPOSES = ['warmup', 'campaign', 'test'] as const;
export type OutboundPurpose = (typeof OUTBOUND_PURPOSES)[number];

// docs/sending.md, Reservation states. `sending` marks a provider call in flight, so a crash mid-call is seen.
export const OUTBOUND_STATES = ['reserved', 'sending', 'sent', 'failed_safe', 'ambiguous', 'skipped'] as const;
export type OutboundState = (typeof OUTBOUND_STATES)[number];
