import type { StatusTone } from '@leadoko/ui/components/ui/StatusTag';
import type { Contact, PersonState } from '../data/types';

export type ContactFilter = PersonState | 'all';

/** The filter pills above Contacts, in the design's order. */
export const CONTACT_FILTERS: readonly { value: ContactFilter; label: string }[] = [
  { value: 'all', label: 'Everyone' },
  { value: 'replied', label: 'Replied' },
  { value: 'opened', label: 'Opened it' },
  { value: 'emailed', label: 'Emailed' },
  { value: 'waiting', label: 'Not emailed yet' },
  { value: 'opted_out', label: 'Said no thanks' },
];

/** Where one contact has got to, in the words the design uses. */
const PERSON_STATE: Record<PersonState, { label: string; tone: StatusTone }> = {
  waiting: { label: 'Not emailed yet', tone: 'neutral' },
  emailed: { label: 'Emailed', tone: 'neutral' },
  opened: { label: 'Opened it', tone: 'neutral' },
  replied: { label: 'Replied', tone: 'good' },
  finished: { label: 'Emailed', tone: 'neutral' },
  bounced: { label: 'Email bounced', tone: 'neutral' },
  opted_out: { label: 'Said no thanks', tone: 'neutral' },
};

/** Where someone is up to; do not contact wins over everything. */
export function contactStatus(contact: Contact): { label: string; tone: StatusTone } {
  if (contact.doNotContact) return { label: 'Do not contact', tone: 'waiting' };
  return PERSON_STATE[contact.state] ?? PERSON_STATE.emailed;
}
