import { cn } from '@leadoko/ui/utils/cn';

export type ChartPoint = { label: string; value: number | null };

type LineChartProps = {
  /** Oldest first. A null value leaves a gap in the line. */
  points: readonly ChartPoint[];
  /** Top of the chart, in the points' unit. */
  max: number;
  /** A dashed line at this value, e.g. the "ready" inbox rate. */
  threshold?: number;
  /** Said by screen readers, e.g. "Inbox rate over 30 days". */
  label: string;
  /** How a value reads in the title of its dot, e.g. "82%". */
  format: (value: number) => string;
  className?: string;
};

const WIDTH = 600;
const HEIGHT = 180;
const PAD = 8;

/** A plain line over time, drawn inline so it reads in both themes. Dots mark the days with a value. */
export default function LineChart({ points, max, threshold, label, format, className }: LineChartProps) {
  const step = points.length > 1 ? (WIDTH - PAD * 2) / (points.length - 1) : 0;
  const x = (index: number) => PAD + index * step;
  const y = (value: number) => PAD + (HEIGHT - PAD * 2) * (1 - Math.min(value, max) / max);

  // One path per unbroken run, so a day with nothing placed shows as a gap rather than a false drop.
  const runs: string[] = [];
  let run: string[] = [];
  points.forEach((point, index) => {
    if (point.value === null) {
      if (run.length) runs.push(run.join(' '));
      run = [];
      return;
    }
    run.push(`${run.length ? 'L' : 'M'}${x(index).toFixed(1)} ${y(point.value).toFixed(1)}`);
  });
  if (run.length) runs.push(run.join(' '));

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={label}
      className={cn('block h-auto w-full overflow-visible', className)}
    >
      {threshold === undefined ? null : (
        <line
          x1={PAD}
          x2={WIDTH - PAD}
          y1={y(threshold)}
          y2={y(threshold)}
          strokeDasharray="6 6"
          vectorEffect="non-scaling-stroke"
          className="stroke-muted"
        />
      )}
      <line x1={PAD} x2={WIDTH - PAD} y1={y(0)} y2={y(0)} vectorEffect="non-scaling-stroke" className="stroke-line" />
      {runs.map((d) => (
        <path
          key={d}
          d={d}
          fill="none"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          className="stroke-ink"
        />
      ))}
      {points.map((point, index) =>
        point.value === null ? null : (
          <circle key={point.label} cx={x(index)} cy={y(point.value)} r="3.5" className="fill-ink">
            <title>{`${point.label}: ${format(point.value)}`}</title>
          </circle>
        )
      )}
    </svg>
  );
}
