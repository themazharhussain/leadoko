import type { Lead, Prisma } from '@leadoko/dal/db';
import type { LeadStatus } from '../leads/lead.schema.js';

// Where a contact is up to, in the dashboard's words. A contact is a person across campaigns; their state is the
// state of their newest lead. Pure, so the mapping is tested on its own.

export const CONTACT_STATES = ['waiting', 'emailed', 'opened', 'replied', 'bounced', 'opted_out'] as const;
export type ContactState = (typeof CONTACT_STATES)[number];

// A lead that finished its sequence without a reply was emailed, which is all the customer needs to know.
const STATE_OF: Record<LeadStatus, ContactState> = {
  queued: 'waiting',
  active: 'emailed',
  replied: 'replied',
  bounced: 'bounced',
  opted_out: 'opted_out',
  finished: 'emailed',
};

/** Emailed, or opened once a person (not a mail server) opened it and nobody has replied. */
export function contactState(lead: Pick<Lead, 'status'> & { openedAt?: Date | null }): ContactState {
  const state = STATE_OF[lead.status as LeadStatus];
  return state === 'emailed' && lead.openedAt ? 'opened' : state;
}

/** The lead statuses behind one contact state, for a filter. */
export function leadStatusesFor(state: ContactState): LeadStatus[] {
  const statuses = (Object.keys(STATE_OF) as LeadStatus[]).filter((status) => STATE_OF[status] === state);
  return state === 'opened' ? leadStatusesFor('emailed') : statuses;
}

/** The leads in one state: by status, and for emailed or opened also by whether a person opened one. */
export function leadFilterFor(state: ContactState): Prisma.LeadWhereInput {
  const byStatus = { status: { in: leadStatusesFor(state) } };
  if (state === 'opened') return { ...byStatus, openedAt: { not: null } };
  if (state === 'emailed') return { ...byStatus, openedAt: null };
  return byStatus;
}

/** "Jane Cooper", "Jane", or the address when no name was ever given. */
export function contactName(lead: { email: string; firstName?: string | null; lastName?: string | null }): string {
  return [lead.firstName, lead.lastName].filter(Boolean).join(' ') || lead.email;
}

/** Every state at zero plus "all", to count into. */
export function emptyStateCounts(): Record<ContactState | 'all', number> {
  const counts = Object.fromEntries(CONTACT_STATES.map((state) => [state, 0])) as Record<ContactState, number>;
  return { ...counts, all: 0 };
}
