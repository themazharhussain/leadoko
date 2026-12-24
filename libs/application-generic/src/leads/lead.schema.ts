export const LEAD_STATUSES = [
  // Waiting for a ready mailbox to start on it.
  'queued',
  // The intro went (or is reserved) and follow-ups are still to come.
  'active',
  'replied',
  'bounced',
  'opted_out',
  // Every step went, or the sequence was given up (stopReason says why).
  'finished',
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

// Why a sequence ended before its last step; absent on a lead that finished every step.
export const LEAD_STOP_REASONS = ['replied', 'bounced', 'opted_out', 'send_failed', 'campaign_deleted'] as const;
export type LeadStopReason = (typeof LEAD_STOP_REASONS)[number];
