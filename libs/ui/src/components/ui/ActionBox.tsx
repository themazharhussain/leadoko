import type { ReactNode } from 'react';

type ActionBoxProps = { title: ReactNode; children?: ReactNode; action: ReactNode };

/** A bordered box for a bigger step at the end of a panel: what it does, then its button. */
export default function ActionBox({ title, children, action }: ActionBoxProps) {
  return (
    <div className="grid justify-items-start gap-2.5 rounded-[10px] border border-line p-4">
      <b>{title}</b>
      {children ? <span className="text-muted text-sm">{children}</span> : null}
      {action}
    </div>
  );
}
