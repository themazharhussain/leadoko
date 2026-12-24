'use client';

import { copyText } from '../../utils/clipboard';
import Button from './Button';

type CopyRowProps = {
  label: string;
  value: string;
  /** A shorter version to show when the value is long (it still copies in full). */
  shown?: string;
};

/** A value to paste somewhere else (a DNS record, a client id), with a Copy button. */
export default function CopyRow({ label, value, shown }: CopyRowProps) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-xl border border-line bg-canvas px-3.5 py-3">
      <span className="col-span-full font-bold text-muted text-sm">{label}</span>
      <code className="font-mono text-sm [overflow-wrap:anywhere]">{shown ?? value}</code>
      <Button variant="ghost" size="sm" onClick={() => copyText(value)}>
        Copy
      </Button>
    </div>
  );
}
