import { toCsv } from '../stats/stats-csv.js';
import type { ContactView } from './contacts-dto.js';

// The "Download this list" file: the same columns the Contacts screen shows, through the shared CSV writer, so a
// cell that starts like a formula is prefixed and never runs in a spreadsheet.

const HEADER = ['Name', 'Email', 'Role', 'Business', 'Website', 'Campaign', 'Status', 'Last emailed', 'Do not contact'];

export function contactsCsv(contacts: ContactView[]): string {
  return toCsv(
    HEADER,
    contacts.map((contact) => [
      contact.name,
      contact.email,
      contact.role,
      contact.org,
      contact.website,
      contact.campaign?.name ?? '',
      contact.state,
      contact.lastEmailedAt ?? '',
      contact.doNotContact ? 'yes' : 'no',
    ])
  );
}
