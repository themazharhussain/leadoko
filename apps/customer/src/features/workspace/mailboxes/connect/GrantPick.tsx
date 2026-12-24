'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Checkbox from '@leadoko/ui/components/ui/Checkbox';
import EmptyState from '@leadoko/ui/components/ui/EmptyState';
import Loading from '@leadoko/ui/components/ui/Loading';
import { LoadError } from '@leadoko/ui/components/ui/QueryState';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { connectGrantUsers, listGrantUsers } from '../../data/grantsApi';
import { workspaceKeys } from '../../data/queryKeys';
import type { Grant } from '../../data/types';
import ModalActions from './ModalActions';
import { useConnect } from './useConnect';

/** Step 3: the company's mailboxes; tick the ones to send from. Each is tested as it connects. */
export default function GrantPick({ grant, onDone }: { grant: Grant; onDone: () => void }) {
  const uid = useId();
  const query = useQuery({
    queryKey: workspaceKeys.grantUsers(grant.id),
    queryFn: () => listGrantUsers(grant.id),
  });
  const users = query.data;
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const available = users?.filter((user) => !user.connected).map((user) => user.address) ?? [];
  const ticked = picked ?? new Set(available);

  const connect = useConnect(() => connectGrantUsers(grant.id, [...ticked]), {
    success: (results) => {
      const failed = results.filter((r) => r.result === 'failed').length;
      return `${formatNumber(results.length - failed)} connected${failed ? `, ${formatNumber(failed)} couldn’t be` : ''}. They start warming up now.`;
    },
    failure: 'Couldn’t connect those email accounts.',
    onDone,
  });

  if (query.error) return <LoadError title="We couldn’t list the email accounts" error={query.error} />;
  if (!users) return <Loading />;
  if (!users.length) {
    return (
      <EmptyState art="accounts" title={`No email accounts found at ${grant.domain}`}>
        Check that the people you want to send from have mailboxes on this domain, then try again.
      </EmptyState>
    );
  }

  const toggle = (address: string) => {
    const next = new Set(ticked);
    if (next.has(address)) next.delete(address);
    else next.add(address);
    setPicked(next);
  };

  return (
    <div className="grid gap-4">
      <b className="font-heading text-[19px]">
        We found {formatNumber(users.length)} email accounts at {grant.domain}
      </b>
      <div className="grid max-h-80 overflow-y-auto rounded-xl border border-line">
        {users.map((user, index) => (
          <label
            key={user.address}
            htmlFor={`${uid}${index}`}
            className="flex min-h-14 cursor-pointer items-center gap-3 border-line border-b px-3.5 py-2.5 last:border-b-0 has-disabled:cursor-default has-disabled:opacity-55"
          >
            <Checkbox
              id={`${uid}${index}`}
              disabled={user.connected}
              checked={user.connected || ticked.has(user.address)}
              onChange={() => toggle(user.address)}
            />
            <span className="grid">
              <b>{user.address}</b>
              {user.connected ? <span className="text-muted text-sm">Already in this workspace</span> : null}
            </span>
          </label>
        ))}
      </div>
      <ModalActions note={`${formatNumber(ticked.size)} picked`}>
        <Button disabled={!ticked.size} loading={connect.isPending} onClick={() => connect.mutate(undefined)}>
          Add {formatNumber(ticked.size)} {ticked.size === 1 ? 'email account' : 'email accounts'}
        </Button>
      </ModalActions>
    </div>
  );
}
