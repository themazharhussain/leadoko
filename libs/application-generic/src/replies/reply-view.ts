import type { InboundMessage } from '@leadoko/dal/db';
import { outboundEmailSchema } from '../sending/outbound-email.js';
import { displayNameOrFallback } from '../text/display-name.js';
import { ANSWER_FALLBACK_SUBJECT } from './limits.js';
import type { ReplyView } from './reply-dto.js';

// One stored reply as the customer sees it (docs/replies.md). Pure: the records come in, the view goes out, so every
// shape (a lead with no name, an email we can no longer read) is tested without a database.

export type StoredReply = InboundMessage;

/** The records a view is drawn from. Each is absent when it was deleted since the reply arrived. */
export type ReplyRecords = {
  lead?: {
    firstName?: string | null;
    lastName?: string | null;
    title?: string | null;
    companyName?: string | null;
    companyDomain?: string | null;
    email: string;
  };
  campaign?: { id: string; name: string };
  mailbox?: { address: string };
  // The stored OutboundEmail of the campaign email the person answered.
  sentMessage?: unknown;
};

/** A reply to a campaign email: the kind a person wrote, tied to a campaign step (never warm-up, never automatic). */
export const CAMPAIGN_REPLY_FILTER = { kind: 'reply', outboundKey: { startsWith: 'campaign:' } } as const;

export function toReplyView(reply: StoredReply, records: ReplyRecords, campaignId: string): ReplyView {
  const { lead } = records;
  const address = reply.fromAddress ?? lead?.email ?? '';
  // Lead names were cleaned when added, but a name is shown to the whole team, so it is checked again on the way out.
  const fullName = [lead?.firstName, lead?.lastName].filter(Boolean).join(' ');
  return {
    id: reply.id,
    name: displayNameOrFallback(fullName, 'person', address),
    ...(lead?.title ? { role: lead.title } : {}),
    org: lead?.companyName ?? lead?.companyDomain ?? address.split('@')[1] ?? '',
    email: address,
    message: reply.excerpt ?? '',
    receivedAt: reply.receivedAt.toISOString(),
    handled: Boolean(reply.handledAt),
    ...(reply.answerKey && reply.handledAt ? { answeredAt: reply.handledAt.toISOString() } : {}),
    campaignId,
    campaignName: records.campaign?.name ?? '',
    sentEmail: sentEmailOf(records.sentMessage),
    ...(records.mailbox ? { fromAddress: records.mailbox.address } : {}),
    ...(reply.label ? { label: reply.label as NonNullable<ReplyView['label']> } : {}),
  };
}

/** The subject and text of the email the person answered; a reservation that cannot be read shows as empty. */
export function sentEmailOf(message: unknown): ReplyView['sentEmail'] {
  const parsed = outboundEmailSchema.safeParse(message);
  if (!parsed.success) return { subject: '', body: '' };
  return { subject: parsed.data.subject, body: parsed.data.text };
}

/** The subject an answer carries: the campaign email's own, so the thread keeps one subject. */
export function answerSubject(message: unknown): string {
  return sentEmailOf(message).subject || ANSWER_FALLBACK_SUBJECT;
}
