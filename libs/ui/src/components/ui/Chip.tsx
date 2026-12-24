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
        'min-h-8 rounded-full border border-line bg-transparent px-3 font-medium text-[13px] text-ink leading-none hover:border-line-focus hover:bg-hover',
        pressed && 'border-brand bg-brand-soft text-brand-strong',
        className
      )}
      {...props}
    />
  );
}
