import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

const TONES = {
  neutral: 'border-line text-muted',
  good: 'border-ok/35 bg-ok-soft text-ok-ink',
  waiting: 'border-warn/35 bg-warn-soft text-warn-ink',
  /** Brand violet: only for people who want to talk. */
  hot: 'border-brand/40 bg-brand-soft text-brand-strong',
  info: 'border-brand/25 bg-info text-brand-strong',
  /** Needs a person now. */
  critical: 'border-danger/35 bg-danger-soft text-danger-ink',
} as const;

export type StatusTone = keyof typeof TONES;

/** A short status in a small outlined pill with a dot: "Ready to send", "Paused", "Wants to talk". */
export default function StatusTag({ tone = 'neutral', children }: { tone?: StatusTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-px font-medium text-xs leading-[1.5] before:size-1.5 before:shrink-0 before:rounded-full before:bg-current before:content-['']",
        TONES[tone]
      )}
    >
      {children}
    </span>
  );
}
