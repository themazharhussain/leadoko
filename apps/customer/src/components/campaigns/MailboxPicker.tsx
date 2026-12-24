'use client';

import Checkbox from '@leadoko/ui/components/ui/Checkbox';
import { LoadError } from '@leadoko/ui/components/ui/QueryState';
import { MAX_PAGE_SIZE } from '@leadoko/ui/utils/paging';
import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { listMailboxes } from '@/api/mailboxesApi';
import { workspaceKeys } from '@/api/queryKeys';
import MailboxState from '@/components/mailboxes/MailboxState';
import type { Mailbox } from '@/types/types';

type MailboxPickerProps = { value: string[]; onChange: (mailboxIds: string[]) => void };

/**
 * Tick the email accounts a campaign sends from. One page of the largest size: a picker can't page, and a workspace
 * with more accounts than that chooses them on the accounts page instead.
 */
export default function MailboxPicker({ value, onChange }: MailboxPickerProps) {
  const id = useId();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [...workspaceKeys.mailboxes(), 'picker'],
    queryFn: () => listMailboxes({ limit: MAX_PAGE_SIZE }),
  });
  const mailboxes = data?.items ?? [];
  const chosen = new Set(value);

  const toggle = (mailbox: Mailbox) => {
    if (chosen.has(mailbox.id)) onChange(value.filter((id) => id !== mailbox.id));
    else onChange([...value, mailbox.id]);
  };

  if (error) return <LoadError title="We couldn’t load your email accounts" error={error} onRetry={() => refetch()} />;
  if (isLoading) return <p className="text-muted text-sm">Loading your email accounts…</p>;
  if (!mailboxes.length) {
    return (
      <p className="text-muted text-sm">No email accounts yet. Connect one under Email accounts, then come back.</p>
    );
  }

  return (
    <ul className="grid gap-2">
      {mailboxes.map((mailbox) => (
        <li key={mailbox.id}>
          <label
            htmlFor={`${id}-${mailbox.id}`}
            className="flex cursor-pointer items-center gap-3 rounded-xl border border-line px-4 py-3 hover:bg-hover"
          >
            <Checkbox id={`${id}-${mailbox.id}`} checked={chosen.has(mailbox.id)} onChange={() => toggle(mailbox)} />
            <span className="grid min-w-0 flex-1 gap-0.5">
              <b className="truncate">{mailbox.displayName ?? mailbox.address}</b>
              <span className="truncate text-muted text-sm">{mailbox.address}</span>
            </span>
            <MailboxState mailbox={mailbox} />
          </label>
        </li>
      ))}
    </ul>
  );
}
