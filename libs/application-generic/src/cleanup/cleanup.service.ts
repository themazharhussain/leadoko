import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { acrossWorkspaces } from '../db/tenancy.js';
import { expiryCutoffs } from './expiry.js';

export type CleanupTally = Record<'invites' | 'contactLocks' | 'inbound' | 'supportSessions' | 'mailboxErrors', number>;

/**
 * Deletes rows whose time is up: expired invites and contact locks, old mailbox
 * errors and support sessions. Postgres has no expiring rows, so this job does what MongoDB's TTL indexes did.
 * Safe to run twice and from many engines: each delete only removes what is already past.
 */
@Injectable()
export class CleanupService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async run(now = new Date()): Promise<CleanupTally> {
    const cutoffs = expiryCutoffs(now);
    return acrossWorkspaces('expired rows are deleted in every workspace', async () => {
      const deleted = await Promise.all([
        this.db.workspaceInvite.deleteMany({ where: { expiresAt: { lt: cutoffs.invitesExpiredBefore } } }),
        this.db.contactLock.deleteMany({ where: { until: { lt: cutoffs.contactLocksEndedBefore } } }),
        this.db.inboundMessage.deleteMany({ where: { expiresAt: { lt: cutoffs.inboundExpiredBefore } } }),
        this.db.supportSession.deleteMany({ where: { expiresAt: { lt: cutoffs.supportSessionsExpiredBefore } } }),
        this.db.mailboxError.deleteMany({ where: { at: { lt: cutoffs.mailboxErrorsBefore } } }),
      ]);
      const [invites, contactLocks, inbound, supportSessions, mailboxErrors] = deleted.map((result) => result.count);
      return {
        invites: invites ?? 0,
        contactLocks: contactLocks ?? 0,
        inbound: inbound ?? 0,
        supportSessions: supportSessions ?? 0,
        mailboxErrors: mailboxErrors ?? 0,
      };
    });
  }
}
