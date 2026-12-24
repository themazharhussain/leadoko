import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';

/** Sent, opened and replied for one version of one email of a saved email. */
export type VersionNumbers = { sent: number; opened: number; replied: number };

// Keyed `${emailIndex}:${version}`; a saved email's email N is step N of every campaign built from it.
export type VersionStats = Map<string, VersionNumbers>;

export const versionKey = (emailIndex: number, version: number) => `${emailIndex}:${version}`;

/**
 * How each version of a saved email is doing, across every campaign built from it (docs/campaigns.md, Versions).
 * Sends from before versions existed count as version A. A reply counts for the person's version and the last email
 * they were sent before it.
 */
@Injectable()
export class VersionStatsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async statsFor(workspaceId: string, campaignIds: string[]): Promise<VersionStats> {
    const stats: VersionStats = new Map();
    if (campaignIds.length === 0) return stats;
    const [sent, replied] = await Promise.all([
      this.db.$queryRaw<{ step: number; version: number; sent: bigint; opened: bigint }[]>`
        SELECT "step", COALESCE("version", 0) AS "version", COUNT(*) AS "sent",
          COUNT(*) FILTER (WHERE "openedAt" IS NOT NULL) AS "opened"
        FROM "sends"
        WHERE "workspaceId" = ${workspaceId}::uuid AND "campaignId" = ANY(${campaignIds}::uuid[]) AND "state" = 'sent'
        GROUP BY 1, 2`,
      this.db.$queryRaw<{ step: number; version: number; replied: bigint }[]>`
        SELECT GREATEST(0, "nextStep" - 1) AS "step", COALESCE("version", 0) AS "version", COUNT(*) AS "replied"
        FROM "leads"
        WHERE "workspaceId" = ${workspaceId}::uuid AND "campaignId" = ANY(${campaignIds}::uuid[]) AND "status" = 'replied'
        GROUP BY 1, 2`,
    ]);
    const at = (step: number, version: number) => {
      const key = versionKey(step, version);
      const numbers = stats.get(key) ?? { sent: 0, opened: 0, replied: 0 };
      stats.set(key, numbers);
      return numbers;
    };
    for (const row of sent) {
      Object.assign(at(row.step, row.version), { sent: Number(row.sent), opened: Number(row.opened) });
    }
    for (const row of replied) at(row.step, row.version).replied = Number(row.replied);
    return stats;
  }
}
