import type { Campaign } from '../data/types';

/** The two numbers a campaign card and header lead with: everyone in it, and everyone who has had an email. */
export function peopleInCampaign(campaign: Campaign): { total: number; emailed: number } {
  const total = Object.values(campaign.counts).reduce((sum, count) => sum + count, 0);
  return { total, emailed: campaign.stats.emailed };
}
