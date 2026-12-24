'use client';

import { MicrosoftLogo } from '@leadoko/ui/components/icons';
import Button from '@leadoko/ui/components/ui/Button';
import Field from '@leadoko/ui/components/ui/Field';
import Input from '@leadoko/ui/components/ui/Input';
import Loading from '@leadoko/ui/components/ui/Loading';
import Notice from '@leadoko/ui/components/ui/Notice';
import { LoadError } from '@leadoko/ui/components/ui/QueryState';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { createGrant, getGrant, microsoftConsent } from '../../data/grantsApi';
import { workspaceKeys } from '../../data/queryKeys';
import { followRedirect } from '../../shared/followRedirect';
import GrantPick from './GrantPick';
import ModalActions from './ModalActions';
import StepPills from './StepPills';

const LABELS = ['Approve in Microsoft', 'Pick email accounts'];

type MicrosoftGrantFlowProps = { grantId?: string; onUseDns: () => void; onDone: () => void };

/**
 * Microsoft whole organisation. The Global Administrator approves on Microsoft's page; Microsoft says which
 * organisation approved and we check the domain is theirs, so no DNS record is needed. Active → pick mailboxes.
 */
export default function MicrosoftGrantFlow({ grantId, onUseDns, onDone }: MicrosoftGrantFlowProps) {
  const uid = useId();
  const grant = useQuery({
    queryKey: workspaceKeys.grant(grantId ?? ''),
    queryFn: () => getGrant(grantId ?? ''),
    enabled: Boolean(grantId),
  });
  const current = grant.data ?? null;
  const [domain, setDomain] = useState('');

  const approve = useAction({
    run: async () => {
      const id = current?.id ?? (await createGrant({ provider: 'microsoft', domain: domain.trim() })).id;
      return microsoftConsent(id);
    },
    invalidates: [],
    failure: 'Couldn’t open Microsoft’s approval screen.',
    onSuccess: followRedirect,
  });

  if (grant.error) return <LoadError title="We couldn’t load this company connection" error={grant.error} />;
  if (grantId && grant.isPending) return <Loading />;
  if (current?.status === 'active') {
    return (
      <div className="grid gap-4">
        <StepPills labels={LABELS} at={2} />
        <GrantPick grant={current} onDone={onDone} />
      </div>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    approve.mutate();
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <StepPills labels={LABELS} at={1} />
      {current?.lastError ? <Notice>{current.lastError}</Notice> : null}
      <p className="text-[15px] text-muted">
        A Global Administrator approves Leadoko once for the whole organisation, on Microsoft’s own page. Nobody else
        has to approve anything, and there are no passwords.
      </p>
      {current ? null : (
        <Field
          htmlFor={`${uid}domain`}
          label="Your company’s domain"
          hint="Or your work email address; we use the part after @."
        >
          <Input
            id={`${uid}domain`}
            required
            placeholder="example.com"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
          />
        </Field>
      )}
      <ModalActions
        note={<TextButton onClick={onUseDns}>Someone else is the administrator? Use a DNS record</TextButton>}
      >
        <Button type="submit" loading={approve.isPending}>
          <MicrosoftLogo className="size-4" /> Approve in Microsoft
        </Button>
      </ModalActions>
    </form>
  );
}
