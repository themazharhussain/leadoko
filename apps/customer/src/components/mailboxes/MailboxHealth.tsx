import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import type { Mailbox, MailboxHealthReason } from '@/types/types';
import { MAILBOX_HEALTH } from './mailboxWords';

/** Why sending slowed or stopped, in plain words, by the API's reason. */
const WHY: Record<MailboxHealthReason, string> = {
  bounces_high:
    'Too many of the emails it sent have bounced, so we’ve slowed or stopped sending from it to protect this email account. It starts again on its own once that settles.',
  blocklisted:
    'Its website address is on a spam blocklist, so we’ve slowed or stopped sending from it. Ask the list to remove it, and sending starts again once it is clear.',
  dns_broken:
    'Its email records (SPF or DMARC) have been failing for 3 days, so sending is paused. Fix them under Website addresses and it starts again.',
};

const HEALTHY = 'Sending is going well. Nothing to do.';
const REST = 'We’ve slowed or stopped sending from it for now to protect this email account.';

function explain(mailbox: Mailbox): string {
  if (mailbox.status === 'reconnect') return 'Sign in again and we’ll check it straight away.';
  if (mailbox.health === 'healthy' || !mailbox.health) return HEALTHY;
  return (mailbox.healthReason && WHY[mailbox.healthReason]) || REST;
}

/** How sending from this email account is going, and why if it isn't going well. */
export default function MailboxHealth({ mailbox }: { mailbox: Mailbox }) {
  const health = MAILBOX_HEALTH[mailbox.health ?? 'healthy'];

  return (
    <section className="grid gap-2">
      <StatusTag tone={health.tone}>{health.label}</StatusTag>
      <p className="m-0 text-[15px] text-muted">{explain(mailbox)}</p>
    </section>
  );
}
