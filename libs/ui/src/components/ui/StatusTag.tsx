import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

const TONES = {
  neutral: 'bg-hover text-muted',
  good: 'bg-ok-soft text-ok',
  waiting: 'bg-warn-soft text-warn',
  /** Kite red: only for people who want to talk. */
  hot: 'bg-red-soft text-red-ink',
  info: 'bg-welcome text-ink',
  /** Needs a person now. */
  critical: 'bg-warn text-panel',
} as const;

export type StatusTone = keyof typeof TONES;

/** A short status in a coloured box: "Ready to send", "Paused", "Wants to talk". */
export default function StatusTag({ tone = 'neutral', children }: { tone?: StatusTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-block whitespace-nowrap rounded-md px-[9px] py-[3px] font-bold text-[13px] leading-[1.4]',
        TONES[tone]
      )}
    >
      {children}
    </span>
  );
}
