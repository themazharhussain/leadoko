import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import type { Mailbox } from '../data/types';
import { gettingReadyNote, MAILBOX_STATUS } from './mailboxWords';

/** "How it's doing": the status, and while getting ready, what it is waiting for. */
export default function MailboxState({ mailbox }: { mailbox: Mailbox }) {
  const status = MAILBOX_STATUS[mailbox.status];
  const note = gettingReadyNote(mailbox);

  return (
    <span className="grid justify-items-start gap-[5px]">
      <StatusTag tone={status.tone}>{status.label}</StatusTag>
      {note ? <small className="text-[13px] text-muted">{note}</small> : null}
    </span>
  );
}
