import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

export type Stat = {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  /** Kite red, for the number that matters most ("Interested"). */
  hot?: boolean;
  /** Muted, for a number that is not being counted ("Off"). */
  quiet?: boolean;
};

const COLUMNS: Record<number, string> = { 3: 'grid-cols-3', 4: 'grid-cols-4', 5: 'grid-cols-5' };

/** One row of three to five headline numbers, divided by hairlines; two by two on a phone. */
export default function StatStrip({ stats }: { stats: readonly Stat[] }) {
  return (
    <dl
      className={cn(
        'm-0 grid rounded-xl border border-line bg-panel max-[760px]:grid-cols-2',
        COLUMNS[stats.length] ?? 'grid-cols-4'
      )}
    >
      {stats.map((stat) => (
        <div
          key={stat.label}
          className="grid min-w-0 gap-0.5 border-line border-l px-[18px] py-3.5 first:border-l-0 max-[760px]:[&:nth-child(3)]:border-l-0 max-[760px]:[&:nth-child(n+3)]:border-t"
        >
          <dt className="text-[13px] text-muted">{stat.label}</dt>
          <dd
            className={cn(
              'm-0 font-bold font-heading text-[26px] tabular-nums leading-[1.1] tracking-[-0.02em]',
              stat.hot && 'text-red-ink',
              stat.quiet && 'text-muted'
            )}
          >
            {stat.value}
          </dd>
          {stat.note ? <dd className="m-0 text-[13px] text-muted">{stat.note}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
