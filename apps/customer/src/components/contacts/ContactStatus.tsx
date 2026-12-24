import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import type { Contact } from '@/types/types';
import { contactStatus } from './contactWords';

/** A contact's status tag, in a list or a panel. */
export default function ContactStatus({ contact }: { contact: Contact }) {
  const status = contactStatus(contact);
  return <StatusTag tone={status.tone}>{status.label}</StatusTag>;
}
