'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Input from '@leadoko/ui/components/ui/Input';
import { useId, useState } from 'react';

type WriteItBoxProps = {
  isReminder: boolean;
  busy: boolean;
  onWrite: (ask: string) => void;
  onCancel: () => void;
};

/** The "Write it for me" box: what the email should say (or nothing), then Write it. */
export default function WriteItBox({ isReminder, busy, onWrite, onCancel }: WriteItBoxProps) {
  const id = useId();
  const [ask, setAsk] = useState('');

  return (
    <div className="grid gap-3 rounded-xl bg-welcome p-[22px]">
      <label htmlFor={id} className="font-bold">
        What should it say? You can leave this empty.
      </label>
      <Input
        id={id}
        value={ask}
        autoFocus
        placeholder={
          isReminder ? 'For example: a short, friendly nudge' : 'For example: mention we helped two clubs this season'
        }
        onChange={(event) => setAsk(event.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" loading={busy} onClick={() => onWrite(ask.trim())}>
          Write it
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <span className="text-muted text-sm">
        It knows what you sell and who this is for. It replaces the message above.
      </span>
    </div>
  );
}
