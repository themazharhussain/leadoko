import { cn } from '@leadoko/ui/utils/cn';
import type { ReactNode } from 'react';

/** A window with a hairline border and a mono title bar. The home page's way of showing what the product does. */
export default function Terminal({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('overflow-hidden rounded-xl border border-line bg-panel text-left', className)}>
      <div className="flex items-center gap-3 border-line border-b px-4 py-2.5">
        <span aria-hidden className="flex gap-1.5">
          <span className="size-2 rounded-full bg-line" />
          <span className="size-2 rounded-full bg-line" />
          <span className="size-2 rounded-full bg-line" />
        </span>
        <span className="truncate font-mono text-muted text-xs">{title}</span>
      </div>
      <div className="grid gap-1 p-4 font-mono text-[13px] leading-6">{children}</div>
    </div>
  );
}

/** One line in a terminal. `dim` for a comment, `mark` for the little symbol that starts it. */
export function TerminalLine({ mark, dim, children }: { mark?: string; dim?: boolean; children: ReactNode }) {
  return (
    <div className={cn('flex min-w-0 gap-2.5', dim ? 'text-muted' : 'text-ink')}>
      <span aria-hidden className="w-3 shrink-0 select-none text-brand-strong">
        {mark}
      </span>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{children}</span>
    </div>
  );
}

/** `key  value` on one line, with the key in a fixed column so a block of them lines up. */
export function TerminalField({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[104px_minmax(0,1fr)] gap-2 pl-[22px] max-[420px]:grid-cols-1 max-[420px]:gap-0">
      <span className="text-muted">{name}</span>
      <span className="text-ink">{children}</span>
    </div>
  );
}
