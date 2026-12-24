import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  /** A quiet number after the label. */
  count?: ReactNode;
  /** Amber outline while not chosen: this group needs a look. */
  attention?: boolean;
};

type SegmentedControlProps<T extends string> = {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  /** `compact`: small mono pills in one frame (currency). `pills`: the filters above a list. */
  variant?: 'compact' | 'pills';
};

const VARIANTS = {
  compact: {
    group: 'gap-0.5 rounded-md border border-line p-[3px]',
    option: 'rounded-[4px] px-2.5 py-1 font-mono text-xs',
    on: 'bg-raised text-ink',
    off: 'text-muted hover:text-ink',
  },
  pills: {
    group: 'flex-wrap gap-2',
    option: 'min-h-8 rounded-full border px-3 font-medium text-[13px]',
    on: 'border-brand/50 bg-brand-soft text-brand-strong',
    off: 'border-line bg-transparent text-muted hover:bg-hover hover:text-ink',
  },
} as const;

/** A row of options where exactly one is on. */
export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  variant = 'compact',
}: SegmentedControlProps<T>) {
  const styles = VARIANTS[variant];

  return (
    <fieldset className={cn('inline-flex min-w-0 justify-self-start', styles.group)}>
      <legend className="sr-only">{label}</legend>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.value)}
            className={cn(
              styles.option,
              on ? styles.on : styles.off,
              !on && option.attention && 'border-warn text-warn-ink'
            )}
          >
            {option.label}
            {option.count !== undefined ? (
              <span className="ml-1.5 font-normal tabular-nums">{option.count}</span>
            ) : null}
          </button>
        );
      })}
    </fieldset>
  );
}
