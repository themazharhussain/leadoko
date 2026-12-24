'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Input from '@leadoko/ui/components/ui/Input';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { type FormEvent, useId, useState } from 'react';
import { renameMailbox } from '../data/adminApi';
import { adminKeys } from '../data/queryKeys';

type AdminMailboxNameBoxProps = {
  mailboxId: string;
  name: string | undefined;
  onSaved: (name: string | undefined) => void;
};

/** The name people see on emails from this customer inbox, changed right here (super_admin). */
export default function AdminMailboxNameBox({ mailboxId, name, onSaved }: AdminMailboxNameBoxProps) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);

  const save = useAction({
    run: (next: string) => renameMailbox(mailboxId, next),
    invalidates: [adminKeys.mailboxes()],
    success: 'Name saved.',
    failure: 'Couldn’t save the name.',
    onSuccess: (saved) => {
      onSaved(saved.displayName);
      setDraft(null);
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (draft?.trim()) save.mutate(draft.trim());
  };

  return (
    <div className="grid justify-items-start gap-2.5 rounded-[10px] border border-line p-4">
      <label htmlFor={`${id}name`} className="font-bold">
        Name people see
      </label>
      {draft === null ? (
        <>
          <span className="text-muted text-sm">{name ?? 'No name yet. People see only the email address.'}</span>
          <Button variant="ghost" size="sm" onClick={() => setDraft(name ?? '')}>
            {name ? 'Change' : 'Add a name'}
          </Button>
        </>
      ) : (
        <form onSubmit={submit} className="grid w-full gap-2.5">
          <Input
            id={`${id}name`}
            autoFocus
            maxLength={80}
            placeholder="Alex Rivera"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={save.isPending}>
              Save
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
