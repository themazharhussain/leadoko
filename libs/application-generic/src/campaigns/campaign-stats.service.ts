import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { CAMPAIGN_REPLY_FILTER } from '../replies/reply-view.js';

/** The four numbers "How it's going" leads with, every one counted from this campaign's own records. */
export type CampaignStats = {
  // People the first email went to.
  emailed: number;
  // People a person (not a mail server) opened an email from, when the campaign counts opens.
  opened: number;
  // People who wrote back.
  replied: number;
  // Replies a person wrote to this campaign's emails: everyone shown under Interested for it.
  interested: number;
};

@Injectable()
export class CampaignStatsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async statsFor(workspaceId: string, campaignId: string): Promise<CampaignStats> {
    const [emailed, opened, replied, interested] = await Promise.all([
      this.db.lead.count({ where: { workspaceId, campaignId, lastSentAt: { not: null } } }),
      this.db.lead.count({ where: { workspaceId, campaignId, openedAt: { not: null } } }),
      this.db.lead.count({ where: { workspaceId, campaignId, status: 'replied' } }),
      this.db.inboundMessage.count({
        where: {
          workspaceId,
          kind: CAMPAIGN_REPLY_FILTER.kind,
          outboundKey: { startsWith: `campaign:${campaignId}:` },
        },
      }),
    ]);
    return { emailed, opened, replied, interested };
  }
}
