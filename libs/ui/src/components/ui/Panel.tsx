import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

/** The hairline card every app section sits in. */
export default function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn('min-w-0 rounded-xl border border-line bg-panel', className)}>{children}</section>;
}

type PanelHeaderProps = {
  title?: ReactNode;
  aside?: ReactNode;
  children?: ReactNode;
};

/** Top bar of a panel: title on the left, a quiet note or controls on the right. */
export function PanelHeader({ title, aside, children }: PanelHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-line border-b px-4 py-3">
      {title ? <h2 className="font-semibold text-sm">{title}</h2> : null}
      {children}
      {aside ? <span className="text-xs text-muted">{aside}</span> : null}
    </header>
  );
}
