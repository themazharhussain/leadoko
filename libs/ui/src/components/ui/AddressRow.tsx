'use client';

import { useId, useState } from 'react';
import Button from './Button';
import Input from './Input';

const ASK = {
  link: { label: 'Link address', placeholder: 'https://yourcompany.co.uk', button: 'Add link' },
  picture: { label: 'Picture address', placeholder: 'https://yourcompany.co.uk/logo.png', button: 'Add picture' },
} as const;

/** One line asking for a web address, under the toolbar, instead of a browser pop-up. */
export default function AddressRow({
  kind,
  onAdd,
  onCancel,
}: {
  kind: 'link' | 'picture';
  onAdd: (address: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [address, setAddress] = useState('');
  const words = ASK[kind];
  const usable =
    /^(https?:\/\/|mailto:|tel:)\S+$/i.test(address.trim()) &&
    (kind === 'link' || /^https?:\/\//i.test(address.trim()));

  return (
    <form
      className="flex flex-wrap items-center gap-2 border-line border-b bg-field p-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (usable) onAdd(address.trim());
      }}
    >
      <label htmlFor={id} className="sr-only">
        {words.label}
      </label>
      <Input
        id={id}
        autoFocus
        value={address}
        placeholder={words.placeholder}
        onChange={(e) => setAddress(e.target.value)}
        className="min-h-[38px] flex-1 py-1.5"
      />
      <Button type="submit" size="sm" variant="dark" disabled={!usable}>
        {words.button}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
    </form>
  );
}
