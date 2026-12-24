export const CAMPAIGN_SEND_STATES = ['reserved', 'sent', 'skipped', 'failed'] as const;
export type CampaignSendState = (typeof CAMPAIGN_SEND_STATES)[number];
