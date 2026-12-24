'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Input from '@leadoko/ui/components/ui/Input';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { showToast } from '@leadoko/ui/utils/toast';
import { type FormEvent, useId, useState } from 'react';
import { addDoNotContact, cleanDoNotContactValue, isDoNotContactValue } from '@/api/doNotContactApi';
import { workspaceKeys } from '@/api/queryKeys';

/** Type one website or address and add it to this list. */
export default function DoNotContactAddRow({ listId }: { listId: string }) {
  const id = useId();
  const [value, setValue] = useState('');

  const add = useAction({
    run: (entry: string) => addDoNotContact([entry], listId),
    invalidates: [workspaceKeys.doNotContact(), workspaceKeys.contacts()],
    success: (result) => (result.added ? 'Added.' : 'That’s already on one of your lists.'),
    failure: 'Couldn’t add it.',
    onSuccess: () => setValue(''),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const entry = cleanDoNotContactValue(value);
    if (isDoNotContactValue(entry)) add.mutate(entry);
    else showToast('Type a website, like smartertechnologies.com, or an email address.', 'error');
  };

  return (
    <form onSubmit={submit} className="flex min-w-0 max-w-[420px] flex-1 flex-wrap gap-2">
      <label htmlFor={id} className="sr-only">
        Add a website or email to this list
      </label>
      <Input
        id={id}
        value={value}
        placeholder="Add a website or email"
        onChange={(event) => setValue(event.target.value)}
        className="min-w-[220px] flex-1"
      />
      <Button type="submit" variant="ghost" loading={add.isPending}>
        Add
      </Button>
    </form>
  );
}
