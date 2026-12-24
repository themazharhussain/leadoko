export const CAMPAIGN_STATUSES = ['draft', 'active', 'paused'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/** `all`: every ready client inbox in the workspace at plan time; `chosen`: only `mailboxIds`. */
export const CAMPAIGN_SEND_FROM = ['all', 'chosen'] as const;
export type CampaignSendFrom = (typeof CAMPAIGN_SEND_FROM)[number];
