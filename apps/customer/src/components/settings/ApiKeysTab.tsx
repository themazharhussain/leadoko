'use client';

import Button from '@leadoko/ui/components/ui/Button';
import ConfirmPanel from '@leadoko/ui/components/ui/ConfirmPanel';
import Field from '@leadoko/ui/components/ui/Field';
import Input from '@leadoko/ui/components/ui/Input';
import Notice from '@leadoko/ui/components/ui/Notice';
import Panel from '@leadoko/ui/components/ui/Panel';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { formatShortDate } from '@leadoko/ui/utils/format';
import { type FormEvent, useId, useState } from 'react';
import { removeProviderKey, saveProviderKey } from '@/api/providerKeysApi';
import { useProviderKeys } from '@/api/queries';
import { workspaceKeys } from '@/api/queryKeys';
import type { ProviderKey } from '@/types/providerKeyTypes';
import { PROVIDER_INFO, PROVIDER_ORDER } from './providerKeyInfo';

/** One row per provider. The workspace brings its own keys; a saved key is never shown again, only its last 4 characters. */
export default function ApiKeysTab() {
  const { data, isPending, isError } = useProviderKeys();
  if (isPending) return <Panel className="p-[22px] text-muted text-sm">Loading your keys…</Panel>;
  if (isError || !data)
    return <Notice tone="danger">We couldn’t load your keys. Refresh the page to try again.</Notice>;

  return (
    <div className="grid gap-4">
      <p className="m-0 text-muted text-sm">
        Leadoko is free. You bring your own keys, and the providers bill you directly for what you use.
        {data.canManage ? '' : ' Only owners and admins can add, replace or remove keys.'}
      </p>
      {PROVIDER_ORDER.map((provider) => {
        const item = data.items.find((entry) => entry.provider === provider);
        return item ? <KeyRow key={provider} item={item} canManage={data.canManage} /> : null;
      })}
    </div>
  );
}

function KeyRow({ item, canManage }: { item: ProviderKey; canManage: boolean }) {
  const uid = useId();
  const info = PROVIDER_INFO[item.provider];
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string>();

  const close = () => {
    setEditing(false);
    setValue('');
    setError(undefined);
  };
  const save = useAction({
    run: (key: string) => saveProviderKey(item.provider, key),
    invalidates: [workspaceKeys.providerKeys()],
    success: `${info.title} saved.`,
    failure: 'Couldn’t save the key.',
    onSuccess: close,
  });
  const remove = useAction({
    run: () => removeProviderKey(item.provider),
    invalidates: [workspaceKeys.providerKeys()],
    success: `${info.title} removed.`,
    failure: 'Couldn’t remove the key.',
    onSuccess: () => setRemoving(false),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const key = value.trim();
    if (!key) {
      setError('Paste your key first.');
      return;
    }
    setError(undefined);
    save.mutate(key);
  };

  return (
    <Panel className="grid gap-3.5 p-[22px] max-[760px]:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 font-bold font-heading text-[19px]">{info.title}</h2>
        <StatusTag tone={item.isSet ? 'good' : 'waiting'}>{item.isSet ? 'Set' : 'Not set'}</StatusTag>
      </div>
      <p className="m-0 text-muted text-sm">
        {info.usedFor}{' '}
        <a href={info.getKeyUrl} target="_blank" rel="noopener noreferrer" className="text-brand underline">
          Get a key
        </a>
      </p>
      {item.isSet ? (
        <p className="m-0 text-sm">
          Ending in <span className="font-mono">{item.last4}</span>
          {item.setBy ? `, added by ${item.setBy}` : ''}
          {item.setAt ? ` on ${formatShortDate(item.setAt)}` : ''}
        </p>
      ) : null}

      {removing ? (
        <ConfirmPanel
          title={`Remove the ${info.title}?`}
          confirmLabel="Yes, remove"
          cancelLabel="No, keep it"
          busy={remove.isPending}
          onConfirm={() => remove.mutate()}
          onCancel={() => setRemoving(false)}
        >
          The key is deleted from Leadoko straight away. Anything that needs it stops until you add another.
        </ConfirmPanel>
      ) : null}

      {editing ? (
        <form noValidate onSubmit={submit} autoComplete="off" className="grid gap-3.5">
          <Field htmlFor={`${uid}key`} label="Paste your key" error={error}>
            <Input
              id={`${uid}key`}
              type="password"
              autoComplete="new-password"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              data-1p-ignore
              data-lpignore="true"
              value={value}
              invalid={Boolean(error)}
              onChange={(event) => setValue(event.target.value)}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" loading={save.isPending}>
              Check and save
            </Button>
            <Button variant="ghost" size="sm" disabled={save.isPending} onClick={close}>
              Cancel
            </Button>
          </div>
        </form>
      ) : canManage && !removing ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setEditing(true)}>
            {item.isSet ? 'Replace' : 'Add'}
          </Button>
          {item.isSet ? (
            <Button variant="ghost" size="sm" onClick={() => setRemoving(true)}>
              Remove
            </Button>
          ) : null}
        </div>
      ) : null}
    </Panel>
  );
}
