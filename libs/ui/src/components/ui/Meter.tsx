import { cn } from '../../utils/cn';

type MeterProps = {
  /** How full, 0 to 1. */
  value: number;
  /** Said by screen readers, e.g. "1,612 of 2,500 emails used". */
  label: string;
  /** Amber instead of ink, for a bar that needs a look (e.g. nearly out of emails). */
  attention?: boolean;
  /** Green instead of ink, for a bar that is where it should be (e.g. every account linked). */
  good?: boolean;
  className?: string;
};

/** A thin progress bar. Width comes from `className` (full width by default). */
export default function Meter({ value, label, attention = false, good = false, className }: MeterProps) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);

  return (
    <span role="img" aria-label={label} className={cn('block h-1.5 overflow-hidden rounded-full bg-hover', className)}>
      <i
        className={cn('block h-full rounded-full', attention ? 'bg-warn' : good ? 'bg-ok' : 'bg-ink')}
        style={{ width: `${percent}%` }}
      />
    </span>
  );
}
