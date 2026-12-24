import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { AdminLookups } from '../admin/admin-lookups.js';
import { EmailOutbox } from '../notify/email-outbox.js';

// The good news about an email account, queued for the workspace's owners: it is connected and ready to send. Each
// email's key names the mailbox and the owner, so it is never sent twice to the same person. An email that cannot be
// queued is logged and never stops anything else.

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

  /** The account is connected and ready to send. */
  async ready(inbox: Inbox): Promise<void> {
    await this.tellOwners(inbox, 'ready', (owner, address) =>
      this.outbox.queueEmail(
        'mailbox/ready',
        owner.email,
        { mailbox_email: address },
        // Once per mailbox and owner, ever.
        [inbox.id, owner.userId]
      )
    );
  }

  private async tellOwners(
    inbox: Inbox,
    news: string,
    queueFor: (owner: Owner, address: string) => Promise<void>
  ): Promise<void> {
    try {
      const mailbox = await this.db.mailbox.findFirst({
        where: { id: inbox.id, workspaceId: inbox.workspaceId },
        select: { address: true },
      });
      if (!mailbox) return;
      const owners = await this.db.member.findMany({
        where: { workspaceId: inbox.workspaceId, role: 'owner' },
        select: { userId: true },
      });
      const users = await this.lookups.usersById(owners.map((owner) => owner.userId));
      for (const [userId, user] of users) await queueFor({ userId, email: user.email }, mailbox.address);
    } catch (error) {
      this.logger.error({ err: error, mailboxId: inbox.id, news }, 'Could not queue the mailbox news');
    }
  }
}
