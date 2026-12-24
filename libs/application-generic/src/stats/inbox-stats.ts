import type { LeadStatus } from '../leads/lead.schema.js';

// Per-inbox counts for the portal (docs/sending.md, Per inbox), added up from what the send and reply loops record:
// campaign emails from the campaign `sends` rows by step, and replies, bounces and opt-outs from the leads each one
// stopped.

// `followUp` is any step after the first email.
export type ColdSentByMailbox = { mailboxId: string; followUp: boolean; sent: number };
export type StoppedLeadsByMailbox = {
  mailboxId: string;
  status: Extract<LeadStatus, 'replied' | 'bounced' | 'opted_out'>;
  n: number;
};

export type InboxRows = {
  coldSent: ColdSentByMailbox[];
  stopped: StoppedLeadsByMailbox[];
};

export type InboxCounts = {
  cold: { sent: number; followUps: number; replies: number; bounces: number; optOuts: number };
};

export function emptyCounts(): InboxCounts {
  return { cold: { sent: 0, followUps: 0, replies: 0, bounces: 0, optOuts: 0 } };
}

export function emptyRows(): InboxRows {
  return { coldSent: [], stopped: [] };
}

/** Counts per mailbox id, every mailbox in `mailboxIds` present even with nothing recorded. */
export function assembleInboxCounts(mailboxIds: string[], rows: InboxRows): Map<string, InboxCounts> {
  const counts = new Map(mailboxIds.map((id) => [id, emptyCounts()]));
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
  return counts;
}

/** Every inbox's counts added up. */
export function totalCounts(counts: Iterable<InboxCounts>): InboxCounts {
  const total = emptyCounts();
  for (const inbox of counts) {
    total.cold.sent += inbox.cold.sent;
    total.cold.followUps += inbox.cold.followUps;
    total.cold.replies += inbox.cold.replies;
    total.cold.bounces += inbox.cold.bounces;
    total.cold.optOuts += inbox.cold.optOuts;
  }
  return total;
}
