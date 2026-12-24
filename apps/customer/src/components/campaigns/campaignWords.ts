import type { StatusTone } from '@leadoko/ui/components/ui/StatusTag';
import type { CampaignStatus, Lead, LeadStatus } from '@/types/types';

/** A campaign's state in plain words, with its colour. */
export const CAMPAIGN_STATE: Record<CampaignStatus, { label: string; tone: StatusTone }> = {
  active: { label: 'Sending', tone: 'good' },
  paused: { label: 'Paused', tone: 'neutral' },
  draft: { label: 'Not started yet', tone: 'info' },
};

/** Where one person in a campaign has got to, in the words the design uses. */
const LEAD_STATE: Record<LeadStatus, { label: string; tone: StatusTone }> = {
  queued: { label: 'Not emailed yet', tone: 'neutral' },
  active: { label: 'Emailed', tone: 'neutral' },
  replied: { label: 'Replied', tone: 'good' },
  bounced: { label: 'Email bounced', tone: 'neutral' },
  opted_out: { label: 'Opted out', tone: 'neutral' },
  finished: { label: 'No reply', tone: 'neutral' },
};

/** The choices in the Status filter above a campaign's people. */
export const LEAD_FILTERS: readonly { value: LeadStatus; label: string }[] = (
  ['queued', 'active', 'replied', 'finished', 'bounced', 'opted_out'] as const
).map((value) => ({ value, label: LEAD_STATE[value].label }));

/** A person's tag: "Opened it" once a person opened an email and nobody has replied yet. */
export function leadState(lead: Pick<Lead, 'status' | 'openedAt'>): { label: string; tone: StatusTone } {
  if (lead.openedAt && (lead.status === 'active' || lead.status === 'finished')) {
    return { label: 'Opened it', tone: 'neutral' };
  }
  return LEAD_STATE[lead.status];
}
