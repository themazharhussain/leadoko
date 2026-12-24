import { cn } from '@leadoko/ui/utils/cn';
import type { ReactNode } from 'react';

export type NumberedStep = {
  title: ReactNode;
  children?: ReactNode;
  /** A button on the right of a compact step. */
  action?: ReactNode;
};

/**
 * Instructions to follow in order, each in its own box with a number.
 * `compact` puts each step on one line, its button on the right, for steps that need no explaining.
 */
export default function NumberedSteps({
  steps,
  compact = false,
}: {
  steps: readonly NumberedStep[];
  compact?: boolean;
}) {
  return (
    <ol className={cn('grid', compact ? 'gap-2' : 'gap-3')}>
      {steps.map((step, index) => (
        <li
          key={index}
          className={cn(
            'grid items-center rounded-xl border border-line',
            compact
              ? 'grid-cols-[28px_minmax(0,1fr)_auto] gap-3 px-3.5 py-2.5'
              : 'grid-cols-[34px_minmax(0,1fr)] gap-3.5 p-4'
          )}
        >
          <span
            aria-hidden
            className={cn(
              'grid place-items-center self-start rounded-full bg-hover font-bold',
              compact ? 'size-7 self-center text-sm' : 'size-[34px]'
            )}
          >
            {index + 1}
          </span>
          <div className="grid content-start gap-2">
            <b className={compact ? 'text-[15px]' : 'text-[17px]'}>{step.title}</b>
            {step.children ? <div className="grid gap-2.5 text-[15px] text-muted">{step.children}</div> : null}
          </div>
          {step.action}
        </li>
      ))}
    </ol>
  );
}
