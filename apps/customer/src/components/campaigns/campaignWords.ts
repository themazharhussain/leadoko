import type { StatusTone } from '@leadoko/ui/components/ui/StatusTag';
import type { CampaignStatus, Lead, LeadStatus, MailProvider, PersonState } from '@/types/types';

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

/** A person's tag: "Opened it" once a person opened an email and nobody has replied yet. */
export function leadState(lead: Pick<Lead, 'status' | 'openedAt'>): { label: string; tone: StatusTone } {
  if (lead.openedAt && (lead.status === 'active' || lead.status === 'finished')) {
    return { label: 'Opened it', tone: 'neutral' };
  }
  return LEAD_STATE[lead.status];
}

/** Who handles a person's email, as the customer would say it. */
export const MAIL_PROVIDER: Record<MailProvider, string> = {
  google: 'Google',
  microsoft: 'Microsoft',
  zoho: 'Zoho',
  yahoo: 'Yahoo',
  other: 'Other',
};

/** Where one contact has got to (the contacts list). */
export const PERSON_STATE: Record<PersonState, { label: string; tone: StatusTone }> = {
  waiting: { label: 'Not emailed yet', tone: 'neutral' },
  emailed: { label: 'Emailed', tone: 'neutral' },
  opened: { label: 'Opened it', tone: 'info' },
  replied: { label: 'Replied', tone: 'good' },
  finished: { label: 'No reply', tone: 'neutral' },
  bounced: { label: 'Email bounced', tone: 'neutral' },
  opted_out: { label: 'Opted out', tone: 'neutral' },
};
