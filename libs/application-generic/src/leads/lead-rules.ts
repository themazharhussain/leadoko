import type { InboundKind } from '../reading/relevance.js';
import type { LeadStatus, LeadStopReason } from './lead.schema.js';

// The pure rules of a lead's life in a campaign: what stops a sequence, and when a company has had enough new
// people (CLAUDE.md, Sending Safety; docs/followup-rules.md). The services turn them into conditional updates.

// docs/campaigns.md, "at most 2–3 per campaign": three people at one company in one campaign, then no more.
export const COMPANY_PER_CAMPAIGN_MAX = 3;
// docs/campaigns.md, "at most 1 new person per company per day".
export const COMPANY_PER_DAY_MAX = 1;

// Statuses in which the sequence may still send.
export const SENDING_STATUSES: readonly LeadStatus[] = ['queued', 'active'];

export type Stop = { status: Extract<LeadStatus, 'replied' | 'bounced' | 'opted_out'>; reason: LeadStopReason };

/**
 * What an inbound message tied to one of our campaign emails does to the lead. A person's reply and a bounce stop
 * the sequence; an automatic reply does not (the person is away, not answering), so follow-ups still go.
 */
export function stopFor(kind: InboundKind): Stop | null {
  if (kind === 'reply') return { status: 'replied', reason: 'replied' };
  if (kind === 'bounce') return { status: 'bounced', reason: 'bounced' };
  return null;
}

/** A bounce that says the address does not exist puts it on the do-not-email list; a full inbox does not. */
export function bounceSuppresses(cause: string | undefined): boolean {
  return cause === 'recipient_invalid';
}

export type CompanyRoom = {
  // People at this domain started on in this workspace today.
  startedToday: number;
  // People at this domain already started on in this campaign.
  inCampaign: number;
};

/** Whether one more person at the company may be started on today. */
export function companyHasRoom(room: CompanyRoom): boolean {
  return room.startedToday < COMPANY_PER_DAY_MAX && room.inCampaign < COMPANY_PER_CAMPAIGN_MAX;
}
