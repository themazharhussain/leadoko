'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Checkbox from '@leadoko/ui/components/ui/Checkbox';
import CopyRow from '@leadoko/ui/components/ui/CopyRow';
import Field from '@leadoko/ui/components/ui/Field';
import FormError from '@leadoko/ui/components/ui/FormError';
import Input from '@leadoko/ui/components/ui/Input';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { errorMessage } from '@leadoko/ui/utils/apiClient';
import { formatNumber } from '@leadoko/ui/utils/format';
import { showToast } from '@leadoko/ui/utils/toast';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { availableSeeds, connectSeeds, listSeeds, type SeedUser } from '../../data/adminApi';
import { adminKeys } from '../../data/queryKeys';
import { Breadcrumb, GOOGLE_ADMIN_DELEGATION, ModalActions, OutLink, StepPills } from './connectBits';

const GOOGLE_PATH = [
  'admin.google.com',
  'Security',
  'Access and data control',
  'API controls',
  'Manage domain-wide delegation',
];

/** Connect every Google seed inbox on a domain, authorised once by its super admin through domain-wide delegation. */
export default function GoogleWholeCompany({ onDone }: { onDone: () => void }) {
  const domainId = useId();
  const adminId = useId();
  const uid = useId();
  const { data: seedsData } = useQuery({ queryKey: adminKeys.seeds(), queryFn: listSeeds });
  const setup = seedsData?.setup;

  const [domain, setDomain] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [found, setFound] = useState<SeedUser[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string>();

  const find = useAction({
    run: () => availableSeeds(domain.trim(), adminEmail.trim()),
    invalidates: [],
    failure: 'We couldn’t read that domain.',
    onSuccess: (reply) => {
      setFound(reply.users);
      setPicked(new Set(reply.users.map((u) => u.address)));
    },
  });

  const connect = useAction({
    run: () => connectSeeds(domain.trim(), adminEmail.trim(), [...picked]),
    invalidates: [adminKeys.seeds(), adminKeys.seedLoad(), adminKeys.mailboxes()],
    success: (reply) => {
      const failed = reply.results.filter((r) => r.result === 'failed').length;
      return `${formatNumber(reply.results.length - failed)} connected${failed ? `, ${formatNumber(failed)} couldn’t be` : ''}. They warm up receiving only.`;
    },
    failure: 'We couldn’t connect those.',
    onSuccess: (reply) => {
      const stuck = reply.results.filter((r) => r.result === 'failed');
      if (stuck.length) showToast(stuck[0].reason ?? 'Some could not connect.', 'error');
      onDone();
    },
  });

  const toggle = (address: string) => {
    const next = new Set(picked);
    if (next.has(address)) next.delete(address);
    else next.add(address);
    setPicked(next);
  };

  if (found) {
    return (
      <div className="grid gap-4">
        <StepPills labels={['Authorise', 'Pick']} at={2} />
        <b className="font-heading text-[19px]">
          We found {formatNumber(found.length)} email {found.length === 1 ? 'account' : 'accounts'} at {domain}
        </b>
        {found.length ? (
          <div className="grid max-h-80 overflow-y-auto rounded-xl border border-line">
            {found.map((user, index) => (
              <label
                key={user.address}
                htmlFor={`${uid}${index}`}
                className="flex min-h-14 cursor-pointer items-center gap-3 border-line border-b px-3.5 py-2.5 last:border-b-0"
              >
                <Checkbox
                  id={`${uid}${index}`}
                  checked={picked.has(user.address)}
                  onChange={() => toggle(user.address)}
                />
                <span className="grid">
                  <b>{user.address}</b>
                  {user.name ? <span className="text-muted text-sm">{user.name}</span> : null}
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p className="text-[15px] text-muted">Every mailbox on {domain} is already connected.</p>
        )}
        <FormError message={connect.error ? errorMessage(connect.error, 'Try again.') : undefined} />
        <ModalActions note={`${formatNumber(picked.size)} picked`}>
          <Button variant="ghost" onClick={() => setFound(null)}>
            Back
          </Button>
          <Button disabled={!picked.size} loading={connect.isPending} onClick={() => connect.mutate()}>
            Add {formatNumber(picked.size)} {picked.size === 1 ? 'seed' : 'seeds'}
          </Button>
        </ModalActions>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <StepPills labels={['Authorise', 'Pick']} at={1} />
      <p className="text-[15px] text-muted">
        A super admin of the domain does this once. It lets Leadoko act for the seed mailboxes you pick, with no app
        passwords.
      </p>
      <Breadcrumb parts={GOOGLE_PATH} />
      <p className="text-muted text-sm">
        Press Add new. Paste the Client ID, then the scopes exactly as they are, then press Authorise.
      </p>
      {setup?.clientId ? <CopyRow label="Client ID" value={setup.clientId} /> : null}
      {setup?.scopes ? (
        <CopyRow
          label="OAuth scopes (comma separated)"
          value={setup.scopes}
          shown="gmail.modify, gmail.settings.basic, admin.directory.user.readonly"
        />
      ) : null}

      <Field htmlFor={domainId} label="Seed domain">
        <Input
          id={domainId}
          value={domain}
          onChange={(e) => setDomain(e.target.value.toLowerCase())}
          placeholder="seeds.example.com"
        />
      </Field>
      <Field htmlFor={adminId} label="A super admin on that domain" hint="Used once to read the mailbox list.">
        <Input
          id={adminId}
          type="email"
          value={adminEmail}
          onChange={(e) => setAdminEmail(e.target.value.toLowerCase())}
          placeholder="admin@seeds.example.com"
        />
      </Field>
      <FormError message={find.error ? errorMessage(find.error, 'Try again.') : error} />
      <ModalActions>
        <OutLink href={GOOGLE_ADMIN_DELEGATION}>Open Google Admin</OutLink>
        <Button
          loading={find.isPending}
          onClick={() => {
            setError(undefined);
            if (!domain.includes('.') || !adminEmail.includes('@')) {
              setError('Enter the domain and a super admin email on it.');
              return;
            }
            find.mutate();
          }}
        >
          I’ve authorised it, find mailboxes
        </Button>
      </ModalActions>
    </div>
  );
}
