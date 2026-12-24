import { cn } from '../../utils/cn';

/**
 * Content-shaped loading block, for lists and headers whose shape we know: it must copy the real layout, so nothing
 * moves when the content arrives. Hidden for the first 300 ms, so a fast load shows nothing. Never a full-page block.
 */
export default function Skeleton({ className, wait = true }: { className?: string; wait?: boolean }) {
  // `wait={false}` shows it at once, for a load known to be slow (a form that is slow to open).
  return (
    <span aria-hidden className={cn('block', wait && 'after-a-moment')}>
      <span className={cn('block animate-pulse rounded-md bg-mute', className)} />
    </span>
  );
}
