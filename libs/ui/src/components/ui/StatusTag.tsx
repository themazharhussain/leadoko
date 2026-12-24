import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

const TONES = {
  neutral: 'bg-hover text-muted',
  good: 'bg-ok-soft text-ok-ink',
  waiting: 'bg-warn-soft text-warn-ink',
  /** Brand violet: only for people who want to talk. */
  hot: 'bg-brand-soft text-brand-strong',
  info: 'bg-info text-brand-strong',
  /** Needs a person now. */
  critical: 'bg-danger-soft text-danger-ink',
} as const;

export type StatusTone = keyof typeof TONES;

/** A short status in a pill with a dot: "Ready to send", "Paused", "Wants to talk". */
export default function StatusTag({ tone = 'neutral', children }: { tone?: StatusTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 font-medium text-[13px] leading-[1.4] before:size-1.5 before:shrink-0 before:rounded-full before:bg-current before:content-['']",
        TONES[tone]
      )}
    >
      {children}
    </span>
  );
}
