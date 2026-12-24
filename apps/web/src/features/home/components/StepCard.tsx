import { cn } from '@leadoko/ui/utils/cn';
import type { ReactNode } from 'react';
import FactGrid, { type Fact } from './FactGrid';
import { LineLabel } from './PageSection';

/** The sky behind a step's picture. The steps run through the night in order. */
const SKIES = {
  dusk: 'bg-dusk',
  night: 'bg-night',
  smallHours: 'bg-small-hours',
  firstLight: 'bg-first-light',
  dawn: 'bg-dawn',
} as const;

type StepCardProps = {
  label: string;
  sublabel: string;
  title: string;
  text: string;
  sky: keyof typeof SKIES;
  /** What the step looks like in the app. */
  picture: ReactNode;
  facts?: readonly Fact[];
  /** Picture beside the text on wide screens, for a card that has the row to itself. */
  wide?: boolean;
  /** Swap sides in a wide card. */
  flip?: boolean;
  children?: ReactNode;
};

/** One step of how it works: a piece of the app against the sky of that hour, and what happens there. */
export default function StepCard({
  label,
  sublabel,
  title,
  text,
  sky,
  picture,
  facts,
  wide = false,
  flip = false,
  children,
}: StepCardProps) {
  return (
    <article
      className={cn(
        'relative grid min-w-0 grid-rows-[auto_1fr] overflow-hidden rounded-3xl border border-line bg-panel',
        wide && 'min-[1000px]:grid-cols-2 min-[1000px]:grid-rows-1'
      )}
    >
      <div
        className={cn(
          'grid min-h-[300px] min-w-0 place-items-center px-5 py-9 min-[600px]:px-9',
          wide ? 'min-[1000px]:min-h-[480px]' : 'min-[860px]:min-h-[380px]',
          flip && 'min-[1000px]:order-last',
          SKIES[sky]
        )}
      >
        {picture}
      </div>
      <div
        className={cn('grid min-w-0 content-start gap-4 p-6 min-[600px]:p-9', wide && 'min-[1000px]:content-center')}
      >
        <LineLabel label={label} sublabel={sublabel} />
        <h2 className="font-bold font-heading text-[clamp(27px,3vw,38px)] leading-[1.08] tracking-[-0.035em]">
          {title}
        </h2>
        <p className="max-w-[58ch] text-muted">{text}</p>
        {facts ? <FactGrid facts={facts} /> : null}
        {children}
      </div>
    </article>
  );
}

/** The white (or, at night, dark) window a picture's rows sit in. */
export function PictureWindow({ title, aside, children }: { title: string; aside: string; children: ReactNode }) {
  return (
    <div className="w-full max-w-[460px] overflow-hidden rounded-2xl bg-panel text-[15px] text-ink shadow-lift">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-line border-b px-5 py-3.5">
        <b className="font-bold font-heading">{title}</b>
        <span className="text-[13px] text-muted">{aside}</span>
      </div>
      {children}
    </div>
  );
}
