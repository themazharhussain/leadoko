'use client';

import Button from '@leadoko/ui/components/ui/Button';
import CopyRow from '@leadoko/ui/components/ui/CopyRow';
import Field from '@leadoko/ui/components/ui/Field';
import Input from '@leadoko/ui/components/ui/Input';
import Notice from '@leadoko/ui/components/ui/Notice';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { type FormEvent, useId, useState } from 'react';
import { createGrant } from '../../data/grantsApi';
import type { Grant, GrantProvider } from '../../data/types';
import ModalActions from './ModalActions';

type GrantProofProps = {
  provider: GrantProvider;
  grant: Grant | null;
  onCreated: (grant: Grant) => void;
  onNext: () => void;
};

/** Step 1: the company's domain (and Google's super admin), then the one DNS record that proves it. */
export default function GrantProof({ provider, grant, onCreated, onNext }: GrantProofProps) {
  const uid = useId();
  const [domain, setDomain] = useState(grant?.domain ?? '');
  const [adminEmail, setAdminEmail] = useState(grant?.adminEmail ?? '');

  const create = useAction({
    run: () =>
      createGrant({
        provider,
        domain: domain
          .trim()
          .toLowerCase()
          .replace(/^www\./, ''),
        adminEmail: provider === 'google' ? adminEmail.trim() : undefined,
      }),
    invalidates: [],
    failure: 'Couldn’t make your record.',
    onSuccess: onCreated,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate();
  };

  if (!grant) {
    return (
      <form onSubmit={submit} className="grid gap-4">
        <p className="text-[15px] text-muted">
          We give you one new DNS record to add. It proves this company is yours. Your email keeps working exactly as it
          does now.
        </p>
        <Field htmlFor={`${uid}domain`} label="Your company’s domain">
          <Input
            id={`${uid}domain`}
            required
            placeholder="example.com"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
          />
        </Field>
        {provider === 'google' ? (
          <Field
            htmlFor={`${uid}admin`}
            label="A super admin’s address"
            hint="The person who will authorise Leadoko in Google Admin."
          >
            <Input
              id={`${uid}admin`}
              type="email"
              required
              placeholder="admin@example.com"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
            />
          </Field>
        ) : null}
        <ModalActions note="Next, we show you the record to add.">
          <Button type="submit" loading={create.isPending}>
            Show my record
          </Button>
        </ModalActions>
      </form>
    );
  }

  return (
    <div className="grid gap-4">
      <Notice>
        <b>Add a new record. Don’t change or delete any record that’s already there.</b> Your existing records are what
        make your email work. This one sits beside them under its own name.
      </Notice>
      <p className="text-muted text-sm">
        Where <b className="text-ink">{grant.domain}</b> is managed (for example GoDaddy, Cloudflare or 123 Reg), open
        DNS, choose Add record, and enter:
      </p>
      <CopyRow label="Type" value={grant.dnsRecord.type} />
      <CopyRow label="Name" value={grant.dnsRecord.name} />
      <CopyRow label="Value" value={grant.dnsRecord.value} />
      <p className="text-muted text-sm">
        Some providers want the full name instead:{' '}
        <b className="text-ink">{`${grant.dnsRecord.name}.${grant.domain}`}</b>. New records can take a few minutes to
        show up.
      </p>
      <ModalActions note="We only read it. Nothing is changed.">
        <Button onClick={onNext}>I’ve added it</Button>
      </ModalActions>
    </div>
  );
}
