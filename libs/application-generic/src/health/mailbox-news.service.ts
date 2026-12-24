import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { AdminLookups } from '../admin/admin-lookups.js';
import { EmailOutbox } from '../notify/email-outbox.js';
import { DEFAULT_TIMEZONE } from '../warmup/plan/warmup-facts.service.js';

// The good news about an email account, queued for the workspace's owners: warm-up has started, and it is ready to
// send. Each email's key names the mailbox and the owner, so neither is ever sent twice to the same person. An email
// that cannot be queued is logged and never stops warm-up.

// Ready once its records pass and the first warm-up emails land (readiness.ts): a day or so, after the 3-day placement
// test for an inbox already in use. Said as the later of the two, so the date is never too early.
const DAYS_UNTIL_READY_AT_MOST = 3 + 1;
const DAY_MS = 86_400_000;
const DATE_WORDS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' };

type Inbox = { id: string; workspaceId: string };
type Owner = { userId: string; email: string };

@Injectable()
export class MailboxNewsService {
  private readonly logger = new Logger(MailboxNewsService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly lookups: AdminLookups,
    private readonly outbox: EmailOutbox
  ) {}

  /** Warm-up has started on this account: when it began and the latest it should be ready. */
  async warmupStarted(inbox: Inbox, now: Date): Promise<void> {
    await this.tellOwners(inbox, 'warm-up started', (owner, address, timeZone) =>
      this.outbox.queueEmail(
        'mailbox/warming',
        owner.email,
        {
          mailbox_email: address,
          warmup_start_date: dateWords(now, timeZone),
          warmup_ready_date: dateWords(new Date(now.getTime() + DAYS_UNTIL_READY_AT_MOST * DAY_MS), timeZone),
        },
        // A mailbox that is disconnected and connected again starts warm-up again, and that is news again.
        [inbox.id, now.toISOString(), owner.userId]
      )
    );
  }

  /** The account finished warming up; `inboxRate` is the share of warm-up email that landed in the inbox, 0 to 1. */
  async ready(inbox: Inbox, inboxRate: number): Promise<void> {
    const percent = String(Math.round(inboxRate * 100));
    await this.tellOwners(inbox, 'ready', (owner, address) =>
      this.outbox.queueEmail(
        'mailbox/ready',
        owner.email,
        { mailbox_email: address, health_score: percent, inbox_rate: percent },
        // Once per mailbox and owner, ever.
        [inbox.id, owner.userId]
      )
    );
  }

  private async tellOwners(
    inbox: Inbox,
    news: string,
    queueFor: (owner: Owner, address: string, timeZone: string) => Promise<void>
  ): Promise<void> {
    try {
      const mailbox = await this.db.mailbox.findFirst({
        where: { id: inbox.id, workspaceId: inbox.workspaceId },
        select: { address: true },
      });
      if (!mailbox) return;
      const workspace = await this.db.workspace.findUnique({
        where: { id: inbox.workspaceId },
        select: { timezone: true },
      });
      const timeZone = workspace?.timezone ?? DEFAULT_TIMEZONE;
      const owners = await this.db.member.findMany({
        where: { workspaceId: inbox.workspaceId, role: 'owner' },
        select: { userId: true },
      });
      const users = await this.lookups.usersById(owners.map((owner) => owner.userId));
      for (const [userId, user] of users) await queueFor({ userId, email: user.email }, mailbox.address, timeZone);
    } catch (error) {
      this.logger.error({ err: error, mailboxId: inbox.id, news }, 'Could not queue the mailbox news');
    }
  }
}

function dateWords(at: Date, timeZone: string): string {
  return at.toLocaleDateString('en-GB', { ...DATE_WORDS, timeZone });
}
