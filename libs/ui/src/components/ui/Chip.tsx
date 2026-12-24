import type { ButtonHTMLAttributes } from 'react';
import { cn } from '../../utils/cn';

type ChipProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Shown as chosen, for a chip that picks one of a few. */
  pressed?: boolean;
};

/** A small rounded suggestion to tap: an example to start from, or a name to pick. */
export default function Chip({ pressed, className, type = 'button', ...props }: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={pressed}
      className={cn(
        'min-h-9 rounded-full border border-line bg-panel px-3.5 font-medium text-sm text-ink leading-none shadow-card hover:border-line-focus',
        pressed && 'border-brand bg-brand-soft text-brand-strong',
        className
      )}
      {...props}
    />
  );
}
