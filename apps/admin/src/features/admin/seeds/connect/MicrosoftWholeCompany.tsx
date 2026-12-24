'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Checkbox from '@leadoko/ui/components/ui/Checkbox';
import EmptyState from '@leadoko/ui/components/ui/EmptyState';
import Field from '@leadoko/ui/components/ui/Field';
import FormError from '@leadoko/ui/components/ui/FormError';
import Input from '@leadoko/ui/components/ui/Input';
import Loading from '@leadoko/ui/components/ui/Loading';
import { LoadError } from '@leadoko/ui/components/ui/QueryState';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { errorMessage } from '@leadoko/ui/utils/apiClient';
import { formatNumber } from '@leadoko/ui/utils/format';
import { showToast } from '@leadoko/ui/utils/toast';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import {
  connectSeedGrantUsers,
  createSeedGrant,
  listSeedGrantUsers,
  startSeedMicrosoftConsent,
} from '../../data/adminApi';
import { adminKeys } from '../../data/queryKeys';
import { ModalActions, StepPills } from './connectBits';

/**
 * Connect every Microsoft 365 seed inbox in an organisation. A Global Administrator approves Leadoko once; on return
 * (resumeGrantId set) the staff are listed to pick from. Each picked inbox becomes a seed.
 */
export default function MicrosoftWholeCompany({
  resumeGrantId,
  onDone,
}: {
  resumeGrantId?: string;
  onDone: () => void;
}) {
  return resumeGrantId ? <Pick grantId={resumeGrantId} onDone={onDone} /> : <Start />;
}

/** Enter the seed organisation's domain, then send the Global Administrator to Microsoft to approve. */
function Start() {
  const domainId = useId();
  const [domain, setDomain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const go = async () => {
    setError(undefined);
    if (!domain.includes('.')) {
      setError('Enter the organisation’s domain, like seeds.example.com.');
      return;
    }
    setBusy(true);
    try {
      const grant = await createSeedGrant(domain.trim().toLowerCase());
      const { url } = await startSeedMicrosoftConsent(grant.id);
      window.location.assign(url);
    } catch (err) {
      setError(errorMessage(err, 'Couldn’t start Microsoft approval.'));
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4">
      <StepPills labels={['Approve', 'Pick']} at={1} />
      <p className="text-[15px] text-muted">
        A Global Administrator approves once for the whole organisation. Nobody else has to approve anything, and there
        are no passwords.
      </p>
      <Field htmlFor={domainId} label="Seed organisation domain">
        <Input
          id={domainId}
          value={domain}
          onChange={(e) => setDomain(e.target.value.toLowerCase())}
          placeholder="seeds.example.com"
        />
      </Field>
      <FormError message={error} />
      <ModalActions note="They approve in Microsoft’s own window.">
        <Button loading={busy} onClick={go}>
          Approve in Microsoft
        </Button>
      </ModalActions>
    </div>
  );
}

/** The staff on the approved organisation; tick the ones to use as seeds. Each is tested as it connects. */
function Pick({ grantId, onDone }: { grantId: string; onDone: () => void }) {
  const uid = useId();
  const query = useQuery({ queryKey: adminKeys.seedGrantUsers(grantId), queryFn: () => listSeedGrantUsers(grantId) });
  const users = query.data?.users;
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const available = users?.filter((u) => !u.connected).map((u) => u.address) ?? [];
  const ticked = picked ?? new Set(available);

  const connect = useAction({
    run: () => connectSeedGrantUsers(grantId, [...ticked]),
    invalidates: [adminKeys.seeds(), adminKeys.seedLoad(), adminKeys.mailboxes()],
    success: (reply) => {
      const failed = reply.results.filter((r) => r.result === 'failed').length;
      return `${formatNumber(reply.results.length - failed)} connected${failed ? `, ${formatNumber(failed)} couldn’t be` : ''}. They warm up receiving only.`;
    },
    failure: 'Couldn’t connect those seeds.',
    onSuccess: (reply) => {
      const stuck = reply.results.filter((r) => r.result === 'failed');
      if (stuck.length) showToast(stuck[0].reason ?? 'Some could not connect.', 'error');
      onDone();
    },
  });

  if (query.error) return <LoadError title="We couldn’t list the mailboxes" error={query.error} />;
  if (!users) return <Loading />;
  if (!users.length) {
    return (
      <EmptyState art="accounts" title="No mailboxes found in that organisation">
        Check the organisation has mailboxes on this tenant, then try again.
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
      <StepPills labels={['Approve', 'Pick']} at={2} />
      <b className="font-heading text-[19px]">We found {formatNumber(users.length)} mailboxes</b>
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
              {user.connected ? (
                <span className="text-muted text-sm">Already a seed</span>
              ) : user.name ? (
                <span className="text-muted text-sm">{user.name}</span>
              ) : null}
            </span>
          </label>
        ))}
      </div>
      <ModalActions note={`${formatNumber(ticked.size)} picked`}>
        <Button disabled={!ticked.size} loading={connect.isPending} onClick={() => connect.mutate()}>
          Add {formatNumber(ticked.size)} {ticked.size === 1 ? 'seed' : 'seeds'}
        </Button>
      </ModalActions>
    </div>
  );
}
