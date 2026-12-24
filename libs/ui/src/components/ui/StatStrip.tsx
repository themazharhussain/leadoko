import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

export type Stat = {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  /** Brand violet, for the number that matters most ("Interested"). */
  hot?: boolean;
  /** Muted, for a number that is not being counted ("Off"). */
  quiet?: boolean;
};

const COLUMNS: Record<number, string> = {
  3: 'min-[761px]:grid-cols-3',
  4: 'min-[761px]:grid-cols-4',
  5: 'min-[761px]:grid-cols-5',
};

/** One row of three to five KPI cards: a quiet label over a big number; two by two on a phone. */
export default function StatStrip({ stats }: { stats: readonly Stat[] }) {
  return (
    <dl className={cn('m-0 grid grid-cols-2 gap-3', COLUMNS[stats.length] ?? 'min-[761px]:grid-cols-4')}>
      {stats.map((stat) => (
        <div
          key={stat.label}
          className="grid min-w-0 content-start gap-1 rounded-2xl border border-line bg-panel px-5 py-4 shadow-card"
        >
          <dt className="text-[13px] text-muted">{stat.label}</dt>
          <dd
            className={cn(
              'm-0 font-medium font-mono text-[28px] tabular-nums leading-[1.1] tracking-[-0.03em]',
              stat.hot && 'text-brand-strong',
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
