import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

type PillCheckProps = {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Shown but not selectable. */
  disabled?: boolean;
  children: ReactNode;
};

/** A round pill that ticks: the days a campaign sends. The tick box itself sits invisibly over the pill. */
export default function PillCheck({ id, checked, onChange, disabled = false, children }: PillCheckProps) {
  return (
    <label
      htmlFor={id}
      className={cn(
        'relative inline-flex min-h-[38px] items-center rounded-full border-[1.5px] border-line px-3.5 font-bold text-muted text-sm leading-none',
        checked && 'border-ink bg-ink text-canvas',
        disabled ? 'cursor-default' : 'cursor-pointer'
      )}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="absolute inset-0 m-0 size-full cursor-[inherit] opacity-0"
      />
      {children}
    </label>
  );
}
