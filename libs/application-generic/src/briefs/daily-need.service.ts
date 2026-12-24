import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { sendFromOf } from '../campaigns/send-from.js';
import { ColdLimitsService } from '../sending/cold-limits.service.js';
import { FOLLOW_UPS_PER_LEAD } from '../sending/limits.js';

// outreach.md §6: need today = new-email slots across the brief's READY inboxes (the campaign's mailboxes that are
// ready, each allowed up to 5 new first emails a day by the cold limits).

@Injectable()
export class DailyNeedService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly coldLimits: ColdLimitsService
  ) {}

  /** New-email slots today across the campaign's ready inboxes; 0 when the campaign is gone or nothing is ready. */
  async readySlots(workspaceId: string, campaignId: string, now = new Date()): Promise<number> {
    const campaign = await this.db.campaign.findFirst({
      where: { id: campaignId, workspaceId, deletedAt: null },
      select: { mailboxIds: true, sendFrom: true, steps: true },
    });
    if (!campaign) return 0;
    // "All ready inboxes" (what a new campaign uses) counts every ready inbox in the workspace, as the planner sends.
    const only = sendFromOf(campaign) === 'all' ? {} : { id: { in: campaign.mailboxIds } };
    const ready = await this.db.mailbox.findMany({
      where: { workspaceId, ...only, kind: 'client', status: 'ready' },
      select: { id: true },
    });
    const followUps = Math.max(0, campaign.steps.length - 1) || FOLLOW_UPS_PER_LEAD;
    let slots = 0;
    for (const mailbox of ready) {
      const limits = await this.coldLimits.limitsFor(workspaceId, mailbox.id, followUps, now);
      slots += limits?.newContacts ?? 0;
    }
    return slots;
  }
}
