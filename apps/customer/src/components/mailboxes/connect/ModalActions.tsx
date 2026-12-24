import type { ReactNode } from 'react';

/** The bottom row of one screen in the add-mailbox window: a quiet note, then its buttons. */
export default function ModalActions({ note, children }: { note?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2.5 border-line border-t pt-4">
      {note ? <span className="mr-auto text-muted text-sm">{note}</span> : null}
      {children}
    </div>
  );
}
