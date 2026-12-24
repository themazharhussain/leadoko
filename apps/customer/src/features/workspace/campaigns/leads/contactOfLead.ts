import type { Campaign, Contact, Lead, PersonState } from '../../data/types';

const STATE_OF: Record<Lead['status'], PersonState> = {
  queued: 'waiting',
  active: 'emailed',
  replied: 'replied',
  bounced: 'bounced',
  opted_out: 'opted_out',
  finished: 'finished',
};

/**
 * One person in a campaign as a contact, so the same panel opens from here and from Contacts. A lead list does
 * not say whether they are on a do not contact list, so that reads as not.
 */
export function contactOfLead(lead: Lead, campaign: Pick<Campaign, 'id' | 'name'>): Contact {
  return {
    id: lead.id,
    name: [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.email,
    email: lead.email,
    role: lead.title ?? '',
    org: lead.companyName ?? lead.companyDomain,
    website: lead.companyDomain,
    campaign: { id: campaign.id, name: campaign.name },
    state: STATE_OF[lead.status],
    lastEmailedAt: lead.lastSentAt,
    doNotContact: false,
  };
}
