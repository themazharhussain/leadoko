import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import type { Mailbox } from '@/types/types';
import { MAILBOX_STATUS } from './mailboxWords';

/** "How it's doing": the status in a few words. */
export default function MailboxState({ mailbox }: { mailbox: Mailbox }) {
  const status = MAILBOX_STATUS[mailbox.status];
  return <StatusTag tone={status.tone}>{status.label}</StatusTag>;
}
