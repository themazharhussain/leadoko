import type { CampaignSendFrom } from './campaign.schema.js';

/** The default for a campaign saved before the choice existed: only the inboxes it was given. */
export const SEND_FROM_DEFAULT: CampaignSendFrom = 'chosen';

/** Tolerant reader: a stored campaign without the field, or with a value this release does not know, sends from its chosen inboxes. */
export function sendFromOf(campaign: { sendFrom?: string | null }): CampaignSendFrom {
  return campaign.sendFrom === 'all' ? 'all' : SEND_FROM_DEFAULT;
}

/** The inboxes a campaign sends from right now: every ready one in the workspace, or only the ones it was given. */
export function campaignSenders<T>(
  campaign: { sendFrom?: string | null; mailboxIds: T[] },
  readyInWorkspace: T[]
): T[] {
  return sendFromOf(campaign) === 'all' ? readyInWorkspace : campaign.mailboxIds;
}
