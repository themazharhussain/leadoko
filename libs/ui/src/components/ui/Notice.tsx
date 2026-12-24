import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

const TONES = {
  attention: 'border-warn/30 bg-warn-soft text-warn-ink',
  danger: 'border-danger/30 bg-danger-soft text-danger-ink',
  good: 'border-ok/30 bg-ok-soft text-ok-ink',
  quiet: 'border-line bg-panel text-muted',
} as const;

type NoticeProps = {
  /** `attention` (amber) when something needs doing; `danger` (red) when something failed; `good` (green) when all is well; `quiet` (grey) for plain news. */
  tone?: 'attention' | 'danger' | 'good' | 'quiet';
  /** A button on the right, e.g. "Show me". */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
};

/** One line that matters above a list: "2 mailboxes need your help." */
export default function Notice({ tone = 'attention', action, className, children }: NoticeProps) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm [&_b]:text-current',
        TONES[tone],
        className
      )}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}
