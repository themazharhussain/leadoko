import type { LeadStatus } from '../leads/lead.schema.js';
import type { InboundKind } from '../reading/relevance.js';
import type { OutboundPurpose } from '../sending/outbound-email.schema.js';

// Per-inbox counts for the portal (docs/portal.md, Per inbox), added up from what the send and reply loops record:
// warm-up sent from the mailbox's day rows (the same counter the admin reads), cold emails from the campaign `sends`
// rows by step, replies, bounces and opt-outs from the leads each one stopped, and warm-up mail received from
// inbound_messages. A reply to a warm-up email is warm-up mail received, never a campaign reply.

export type WarmupSentByMailbox = { mailboxId: string; sent: number };
// `followUp` is any step after the first email.
export type ColdSentByMailbox = { mailboxId: string; followUp: boolean; sent: number };
export type StoppedLeadsByMailbox = {
  mailboxId: string;
  status: Extract<LeadStatus, 'replied' | 'bounced' | 'opted_out'>;
  n: number;
};
// `purpose` is that of the email the message answers; a warm-up email received from a seed has none.
export type ReceivedByMailbox = { mailboxId: string; kind: InboundKind; purpose?: OutboundPurpose; n: number };

export type InboxRows = {
  warmupSent: WarmupSentByMailbox[];
  coldSent: ColdSentByMailbox[];
  stopped: StoppedLeadsByMailbox[];
  received: ReceivedByMailbox[];
};

export type InboxCounts = {
  warmup: { sent: number; received: number };
  cold: { sent: number; followUps: number; replies: number; bounces: number; optOuts: number };
};

export function emptyCounts(): InboxCounts {
  return { warmup: { sent: 0, received: 0 }, cold: { sent: 0, followUps: 0, replies: 0, bounces: 0, optOuts: 0 } };
}

export function emptyRows(): InboxRows {
  return { warmupSent: [], coldSent: [], stopped: [], received: [] };
}

/** Counts per mailbox id, every mailbox in `mailboxIds` present even with nothing recorded. */
export function assembleInboxCounts(mailboxIds: string[], rows: InboxRows): Map<string, InboxCounts> {
  const counts = new Map(mailboxIds.map((id) => [id, emptyCounts()]));
  for (const row of rows.warmupSent) {
    const inbox = counts.get(row.mailboxId);
    if (inbox) inbox.warmup.sent += row.sent;
  }
  for (const row of rows.coldSent) {
    const inbox = counts.get(row.mailboxId);
    if (!inbox) continue;
    if (row.followUp) inbox.cold.followUps += row.sent;
    else inbox.cold.sent += row.sent;
  }
  for (const row of rows.stopped) {
    const inbox = counts.get(row.mailboxId);
    if (!inbox) continue;
    if (row.status === 'replied') inbox.cold.replies += row.n;
    else if (row.status === 'bounced') inbox.cold.bounces += row.n;
    else inbox.cold.optOuts += row.n;
  }
  for (const row of rows.received) {
    const inbox = counts.get(row.mailboxId);
    if (!inbox) continue;
    if (row.kind === 'warmup_received' || (row.kind === 'reply' && row.purpose === 'warmup'))
      inbox.warmup.received += row.n;
  }
  return counts;
}

/** Every inbox's counts added up. */
export function totalCounts(counts: Iterable<InboxCounts>): InboxCounts {
  const total = emptyCounts();
  for (const inbox of counts) {
    total.warmup.sent += inbox.warmup.sent;
    total.warmup.received += inbox.warmup.received;
    total.cold.sent += inbox.cold.sent;
    total.cold.followUps += inbox.cold.followUps;
    total.cold.replies += inbox.cold.replies;
    total.cold.bounces += inbox.cold.bounces;
    total.cold.optOuts += inbox.cold.optOuts;
  }
  return total;
}
