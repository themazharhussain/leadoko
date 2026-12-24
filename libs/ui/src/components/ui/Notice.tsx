import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

const TONES = {
  attention: 'bg-warn-soft text-warn',
  good: 'bg-ok-soft text-ok',
  quiet: 'bg-hover text-muted',
} as const;

type NoticeProps = {
  /** `attention` (amber) when something needs doing; `good` (green) when all is well; `quiet` (grey) for plain news. */
  tone?: 'attention' | 'good' | 'quiet';
  /** A button on the right, e.g. "Show me". */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
};

/** One line that matters above a list: "2 mailboxes need your help." */
export default function Notice({ tone = 'attention', action, className, children }: NoticeProps) {
  return (
    <div
      role="status"
      className={cn(
        'flex flex-wrap items-center gap-3.5 rounded-xl px-5 py-3.5 text-[15px] [&_b]:text-current',
        TONES[tone],
        className
      )}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}
