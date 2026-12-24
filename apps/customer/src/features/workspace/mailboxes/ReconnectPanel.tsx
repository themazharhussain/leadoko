'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Field from '@leadoko/ui/components/ui/Field';
import Input from '@leadoko/ui/components/ui/Input';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { type FormEvent, useId, useState } from 'react';
import { reconnectWithPassword, startMicrosoft } from '../data/mailboxesApi';
import { workspaceKeys } from '../data/queryKeys';
import type { Mailbox } from '../data/types';
import { followRedirect } from '../shared/followRedirect';

/** An email account that stopped working: sign in with Microsoft again, or type its new password. History is kept. */
export default function ReconnectPanel({ mailbox, onDone }: { mailbox: Mailbox; onDone: () => void }) {
  const id = useId();
  const [password, setPassword] = useState('');
  const microsoft = mailbox.provider === 'microsoft';

  const signIn = useAction({
    run: () => startMicrosoft(mailbox.id),
    invalidates: [],
    failure: 'Couldn’t open Microsoft sign-in.',
    onSuccess: followRedirect,
  });

  const save = useAction({
    run: () => reconnectWithPassword(mailbox, password),
    invalidates: [workspaceKeys.mailboxes()],
    success: `Thanks. ${mailbox.address} is sending again.`,
    failure: 'Couldn’t sign this email account in again.',
    onSuccess: onDone,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (password.trim()) save.mutate();
  };

  return (
    <div className="grid gap-3 rounded-xl bg-warn-soft px-5 py-4 text-warn">
      <b>We can’t get into this email account any more. The password was probably changed.</b>
      {microsoft ? (
        <>
          <span>Sign in again and it starts sending straight away.</span>
          <Button size="sm" loading={signIn.isPending} onClick={() => signIn.mutate()} className="justify-self-start">
            Sign in again
          </Button>
        </>
      ) : (
        <form onSubmit={submit} className="grid gap-3 text-ink">
          <Field
            htmlFor={id}
            label={mailbox.auth === 'app_password' ? 'New Google app password' : 'New password'}
            hint="We check it before saving. It starts sending straight away."
          >
            <Input id={id} value={password} autoComplete="off" onChange={(event) => setPassword(event.target.value)} />
          </Field>
          <Button type="submit" size="sm" loading={save.isPending} className="justify-self-start">
            Sign in again
          </Button>
        </form>
      )}
    </div>
  );
}
