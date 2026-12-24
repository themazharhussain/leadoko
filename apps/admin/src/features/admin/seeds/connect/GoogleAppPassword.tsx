'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Field from '@leadoko/ui/components/ui/Field';
import Input from '@leadoko/ui/components/ui/Input';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { connectSeedAppPassword } from '../../data/adminApi';
import { adminKeys } from '../../data/queryKeys';
import {
  GOOGLE_APP_PASSWORDS,
  GOOGLE_TWO_STEP,
  InlineOutLink,
  ModalActions,
  NO_AUTOFILL_EMAIL,
  NO_AUTOFILL_PASSWORD,
} from './connectBits';

/** One Google seed inbox: two short steps at Google, then the name, the address and the 16 letters, on one screen. */
export default function GoogleAppPassword({ onDone }: { onDone: () => void }) {
  const uid = useId();
  const [values, setValues] = useState({ displayName: '', address: '', appPassword: '' });
  const set = (key: keyof typeof values) => (event: { target: { value: string } }) =>
    setValues({ ...values, [key]: event.target.value });

  const connect = useAction({
    run: () =>
      connectSeedAppPassword({
        address: values.address,
        appPassword: values.appPassword,
        displayName: values.displayName.trim() || undefined,
      }),
    invalidates: [adminKeys.seeds(), adminKeys.seedLoad(), adminKeys.mailboxes()],
    success: 'Seed connected. It warms up receiving only.',
    failure: 'Couldn’t connect this seed.',
    onSuccess: onDone,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    connect.mutate();
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <p className="text-[15px] text-muted">Google needs an app password for Leadoko. It’s not the normal password.</p>
      <ol className="m-0 grid list-none gap-2 rounded-xl bg-welcome p-4 text-[15px]">
        <GoogleStep number={1}>
          Turn on <InlineOutLink href={GOOGLE_TWO_STEP}>2-Step Verification</InlineOutLink>. Skip this if it’s already
          on.
        </GoogleStep>
        <GoogleStep number={2}>
          Make an <InlineOutLink href={GOOGLE_APP_PASSWORDS}>app password</InlineOutLink> named <b>Leadoko</b>, and copy
          the 16 letters.
        </GoogleStep>
      </ol>
      <div className="grid gap-3.5 min-[561px]:grid-cols-2">
        <Field htmlFor={`${uid}name`} label="Name, as people see it">
          <Input id={`${uid}name`} placeholder="Alex Rivera" value={values.displayName} onChange={set('displayName')} />
        </Field>
        <Field htmlFor={`${uid}address`} label="Gmail address">
          <Input
            id={`${uid}address`}
            type="email"
            required
            {...NO_AUTOFILL_EMAIL}
            placeholder="alex@company.com"
            value={values.address}
            onChange={set('address')}
          />
        </Field>
      </div>
      <Field htmlFor={`${uid}password`} label="The 16 letters from Google">
        <Input
          id={`${uid}password`}
          required
          {...NO_AUTOFILL_PASSWORD}
          placeholder="abcd efgh ijkl mnop"
          value={values.appPassword}
          onChange={set('appPassword')}
        />
      </Field>
      <ModalActions note="We check it with Google before saving.">
        <Button type="submit" loading={connect.isPending}>
          Connect
        </Button>
      </ModalActions>
    </form>
  );
}

function GoogleStep({ number, children }: { number: number; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className="grid size-6 flex-none place-items-center rounded-full bg-panel font-bold text-[13px]">
        {number}
      </span>
      <span>{children}</span>
    </li>
  );
}
