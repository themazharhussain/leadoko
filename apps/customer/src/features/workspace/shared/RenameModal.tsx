'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Field from '@leadoko/ui/components/ui/Field';
import Input from '@leadoko/ui/components/ui/Input';
import Modal from '@leadoko/ui/components/ui/Modal';
import { useAction } from '@leadoko/ui/hooks/useAction';
import type { QueryKey } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';

type RenameModalProps = {
  title: string;
  name: string;
  save: (name: string) => Promise<void>;
  invalidates: QueryKey[];
  onClose: () => void;
};

/** One field, one Save: give a saved email or a list a new name. */
export default function RenameModal({ title, name: current, save, invalidates, onClose }: RenameModalProps) {
  const id = useId();
  const [name, setName] = useState(current);

  const rename = useAction({
    run: () => save(name.trim()),
    invalidates,
    success: 'Renamed.',
    failure: 'Couldn’t rename it.',
    onSuccess: onClose,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim()) rename.mutate();
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <Button type="submit" form={id} loading={rename.isPending}>
          Save
        </Button>
      }
    >
      <form id={id} onSubmit={submit}>
        <Field htmlFor={`${id}name`} label="Name">
          <Input id={`${id}name`} autoFocus value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}
