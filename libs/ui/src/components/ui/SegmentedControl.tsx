import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';
import { formatNumber } from '../../utils/format';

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
    group: 'gap-0.5 rounded-full border border-line p-[3px]',
    option: 'rounded-full px-3 py-1.5 font-mono text-[13px]',
    on: 'bg-ink text-canvas',
    off: 'text-muted hover:text-ink',
  },
  pills: {
    group: 'flex-wrap gap-2',
    option: 'min-h-[34px] rounded-full border-[1.5px] px-3.5 font-bold text-sm',
    on: 'border-ink bg-ink text-canvas',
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
              !on && option.attention && 'border-warn text-warn'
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

/**
 * Puts a count after every option's label once the API sent counts (`all` included), 0 included, so the filters
 * never appear or vanish as numbers change. Until the counts arrive the options show without numbers.
 */
export function withCounts<T extends string>(
  options: readonly SegmentOption<T>[],
  counts: Record<string, number> | undefined
): SegmentOption<T>[] {
  if (!counts) return [...options];
  return options.map((option) => ({ ...option, count: formatNumber(counts[option.value] ?? 0) }));
}
