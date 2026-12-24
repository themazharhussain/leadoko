import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { acrossWorkspaces } from '../db/tenancy.js';
import { AppError } from '../errors/error-codes.js';
import { ZapmailClient } from '../providers/zapmail/zapmail.client.js';
import { VALKEY } from '../queues/valkey.module.js';
import { AuditService } from '../workspaces/audit.service.js';

// A seed's own record at Zapmail, shown to a super admin as Zapmail shows it (docs/admin.md, Seed sign-in details).
// Seeds only, never a customer's inbox. Every value is read live from Zapmail when asked and never stored here; the
// password is read only on its own request, and each read is filed in the staff audit log first.

const DAY_SECONDS = 24 * 60 * 60;
// A seed's Zapmail id does not change, so one search finds it for a week of code refreshes.
const MAILBOX_ID_DAYS = 7;
// The Google admin mailboxes change only when a domain is set up, so the list's Admin tags are read hourly.
const ADMIN_LIST_SECONDS = 60 * 60;
const ADMINS_KEY = 'zapmail:google-admins';

export type SeedZapmailDetails =
  | { found: false }
  | {
      found: true;
      firstName: string;
      lastName: string;
      username: string;
      // The Google Workspace admin mailbox of its domain.
      isAdmin: boolean;
      hasPassword: boolean;
      hasLoginCode: boolean;
    };

type SeedRecord = { id: string; address: string; provider: string };

@Injectable()
export class AdminSeedZapmailService {
  private readonly logger = new Logger(AdminSeedZapmailService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly zapmail: ZapmailClient,
    private readonly audit: AuditService,
    @Inject(VALKEY) private readonly valkey: Redis
  ) {}

  /** Names, username and whether it is its domain's admin. No secret leaves this method. */
  async details(seedId: string): Promise<SeedZapmailDetails> {
    const seed = await this.seed(seedId);
    const mailbox = await this.zapmail.mailboxByAddress(seed.address);
    if (!mailbox) return { found: false };
    await this.valkey.set(idKey(seed.address), mailbox.id, 'EX', MAILBOX_ID_DAYS * DAY_SECONDS);
    const admins = await this.googleAdmins();
    return {
      found: true,
      firstName: mailbox.firstName,
      lastName: mailbox.lastName,
      username: mailbox.username,
      isAdmin: seed.provider === 'google' && admins.has(seed.address),
      hasPassword: Boolean(mailbox.password),
      hasLoginCode: Boolean(mailbox.totpSecret),
    };
  }

  /** The password, for a super admin who asked to see it. The read is audited before Zapmail is even asked. */
  async password(seedId: string, userId: string, requestId?: string): Promise<string> {
    const seed = await this.seed(seedId);
    await this.audit.recordStaff({
      userId,
      action: 'admin.seed.password_viewed',
      targetId: seed.id,
      details: { address: seed.address },
      requestId,
    });
    const mailbox = await this.zapmail.mailboxById(await this.zapmailId(seed.address));
    if (!mailbox?.password) throw new AppError('NOT_FOUND', 'Zapmail has no password for this seed.');
    return mailbox.password;
  }

  /** The current two-step sign-in code and how many seconds it has left. */
  async loginCode(seedId: string): Promise<{ code: string; expiresInS: number }> {
    const seed = await this.seed(seedId);
    return this.zapmail.signinCode(await this.zapmailId(seed.address));
  }

  /** The addresses that are their Google domain's admin, for the list's Admin tags. Unknown means none tagged. */
  async googleAdmins(): Promise<Set<string>> {
    const cached = await this.valkey.get(ADMINS_KEY);
    if (cached !== null) return new Set(JSON.parse(cached) as string[]);
    try {
      const admins: string[] = [];
      for (let page = 1, pages = 1; page <= pages; page += 1) {
        const result = await this.zapmail.ownedDomains({ page });
        pages = result.totalPages;
        for (const domain of result.domains) if (domain.dmarcEmail) admins.push(domain.dmarcEmail);
      }
      await this.valkey.set(ADMINS_KEY, JSON.stringify(admins), 'EX', ADMIN_LIST_SECONDS);
      return new Set(admins);
    } catch (error) {
      // The seed list must still load when Zapmail does not answer; it just shows no Admin tags this time.
      this.logger.warn(
        { reason: error instanceof Error ? error.name : 'unknown' },
        'Could not read the admin mailboxes'
      );
      return new Set();
    }
  }

  private async seed(seedId: string): Promise<SeedRecord> {
    const seed = await acrossWorkspaces('admin reads one of our own seeds', () =>
      this.db.mailbox.findFirst({
        where: { id: seedId, kind: 'seed' },
        select: { id: true, address: true, provider: true },
      })
    );
    if (!seed) throw new AppError('NOT_FOUND');
    return seed;
  }

  private async zapmailId(address: string): Promise<string> {
    const cached = await this.valkey.get(idKey(address));
    if (cached) return cached;
    const mailbox = await this.zapmail.mailboxByAddress(address);
    if (!mailbox) throw new AppError('NOT_FOUND', 'Zapmail has no mailbox with this address.');
    await this.valkey.set(idKey(address), mailbox.id, 'EX', MAILBOX_ID_DAYS * DAY_SECONDS);
    return mailbox.id;
  }
}

function idKey(address: string): string {
  return `zapmail:mailbox-id:${address.toLowerCase()}`;
}
