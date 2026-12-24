import { DB, type Db, isUniqueViolation } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import type { SuppressionReason } from './suppression.schema.js';

// The workspace's do-not-email list (outreach.md §12). Read when a lead is chosen and again right before a send;
// written by an unsubscribe click, a hard bounce, or the customer.

@Injectable()
export class SuppressionsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Whether this address, or its whole domain, must not be emailed by this workspace. */
  async blocks(workspaceId: string, email: string): Promise<boolean> {
    const blocked = await this.blockedAmong(workspaceId, [email]);
    return blocked.has(email.toLowerCase());
  }

  /** Which of these addresses are blocked, by address or by domain. One query for a whole import. */
  async blockedAmong(workspaceId: string, emails: string[]): Promise<Set<string>> {
    const addresses = [...new Set(emails.map((email) => email.toLowerCase()))];
    if (addresses.length === 0) return new Set();
    const domains = [...new Set(addresses.map(domainOf))];
    const rows = await this.db.suppression.findMany({
      where: { workspaceId, value: { in: [...addresses, ...domains] } },
      select: { value: true },
    });
    const values = new Set(rows.map((row) => row.value));
    return new Set(addresses.filter((email) => values.has(email) || values.has(domainOf(email))));
  }

  /** Adds an address once; adding it again keeps the first reason. */
  async add(workspaceId: string, value: string, kind: 'email' | 'domain', reason: SuppressionReason) {
    try {
      await this.db.suppression.create({ data: { workspaceId, value: value.toLowerCase(), kind, reason } });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
}

function domainOf(email: string): string {
  return email.split('@')[1] ?? '';
}
