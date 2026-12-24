import { type Campaign, DB, type Db, type Lead } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { pickVersion, type VersionResult, wordingsOf } from '../campaigns/email-versions.js';

type VersionLead = Pick<Lead, 'id' | 'workspaceId' | 'campaignId' | 'version'>;

/** Gives each new person their email version (docs/campaigns.md, Versions), counted from the campaign's own people. */
@Injectable()
export class CampaignVersionsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * The person's version: the one they already have, or a new one picked from how each version is doing. Saved only
   * where none is set, so a plan that crashed or ran twice never changes the wording a person was given.
   */
  async versionFor(campaign: Pick<Campaign, 'steps'>, lead: VersionLead): Promise<number> {
    if (lead.version !== null) return lead.version;
    const intro = campaign.steps[0];
    const count = intro ? wordingsOf(intro).length : 1;
    const chosen = count > 1 ? pickVersion(await this.results(lead, count)) : 0;
    const [saved] = await this.db.lead.updateManyAndReturn({
      where: { id: lead.id, workspaceId: lead.workspaceId, version: null },
      data: { version: chosen },
      select: { version: true },
    });
    if (saved?.version != null) return saved.version;
    const current = await this.db.lead.findFirst({
      where: { id: lead.id, workspaceId: lead.workspaceId },
      select: { version: true },
    });
    return current?.version ?? chosen;
  }

  /** People given each version so far, and how many of them replied. */
  async results(ref: Pick<VersionLead, 'workspaceId' | 'campaignId'>, count: number): Promise<VersionResult[]> {
    const where = { workspaceId: ref.workspaceId, campaignId: ref.campaignId, version: { not: null } };
    const [people, replied] = await Promise.all([
      this.db.lead.groupBy({ by: ['version'], where, _count: { _all: true } }),
      this.db.lead.groupBy({ by: ['version'], where: { ...where, status: 'replied' }, _count: { _all: true } }),
    ]);
    return Array.from({ length: count }, (_, version) => ({
      people: people.find((row) => row.version === version)?._count._all ?? 0,
      replied: replied.find((row) => row.version === version)?._count._all ?? 0,
    }));
  }
}
