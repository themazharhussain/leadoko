import { TickIcon } from '@leadoko/ui/components/icons';
import { cn } from '@leadoko/ui/utils/cn';

/** Where a wizard is: done steps ticked, the current one dark. `at` is 1-based. */
export default function StepPills({ labels, at }: { labels: readonly string[]; at: number }) {
  return (
    <ol className="flex flex-wrap gap-2">
      {labels.map((label, index) => {
        const step = index + 1;
        return (
          <li
            key={label}
            aria-current={step === at ? 'step' : undefined}
            className={cn(
              'flex items-center gap-2 rounded-full border-[1.5px] py-1.5 pr-3.5 pl-1.5 font-bold text-sm',
              step === at ? 'border-ink text-ink' : 'border-line text-muted'
            )}
          >
            <span
              className={cn(
                'grid size-[26px] place-items-center rounded-full text-[13px]',
                step < at ? 'bg-ok-soft text-ok' : step === at ? 'bg-ink text-canvas' : 'bg-hover'
              )}
            >
              {step < at ? <TickIcon className="size-4 stroke-[2.2]" /> : step}
            </span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}
