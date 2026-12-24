import { cn } from '../../utils/cn';

type HealthRingProps = {
  /** Out of 100, or null when it can't be measured right now. */
  score: number | null;
  size?: 'sm' | 'lg';
};

const RADIUS = 17;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** At or above: healthy (green). */
export const HEALTH_GOOD = 85;
/** At or above: fair (grey); below: needs a look (amber). */
export const HEALTH_FAIR = 70;

/** A score out of 100 as a ring: green when good, grey when fair, amber when it needs a look. */
export default function HealthRing({ score, size = 'sm' }: HealthRingProps) {
  const tone =
    score === null ? '' : score >= HEALTH_GOOD ? 'stroke-ok' : score >= HEALTH_FAIR ? 'stroke-muted' : 'stroke-warn';

  return (
    <span
      role="img"
      aria-label={score === null ? 'Health unknown' : `Health ${score} of 100`}
      className={cn('relative inline-block shrink-0', size === 'lg' ? 'size-16' : 'size-10')}
    >
      <svg viewBox="0 0 40 40" aria-hidden className="block size-full -rotate-90">
        <circle cx="20" cy="20" r={RADIUS} fill="none" strokeWidth="3" className="stroke-mute" />
        {score === null ? null : (
          <circle
            cx="20"
            cy="20"
            r={RADIUS}
            fill="none"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - score / 100)}
            className={tone}
          />
        )}
      </svg>
      <b
        aria-hidden
        className={cn(
          'absolute inset-0 grid place-items-center font-heading tabular-nums leading-none',
          size === 'lg' ? 'text-lg' : 'text-[13px]'
        )}
      >
        {score ?? '?'}
      </b>
    </span>
  );
}
