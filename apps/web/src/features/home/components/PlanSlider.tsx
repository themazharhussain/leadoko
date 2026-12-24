import { PLAN_TIERS } from '@leadoko/ui/constants/pricing';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useId } from 'react';

type PlanSliderProps = {
  tierIndex: number;
  onChange: (index: number) => void;
};

const TICK_LABELS = ['1k', '2.5k', '5k', '10k', '25k'] as const;

/** Emails-a-month slider: a thin ink track with the kite-red diamond as the thumb. */
export default function PlanSlider({ tierIndex, onChange }: PlanSliderProps) {
  const emails = formatNumber(PLAN_TIERS[tierIndex]);
  const uid = useId();

  return (
    <div className="grid max-w-[620px] gap-3">
      <div className="flex justify-between gap-3 text-base">
        <label htmlFor={`${uid}tier`}>Emails sent a month</label>
        <output htmlFor={`${uid}tier`} className="font-mono tabular-nums">
          {emails}
        </output>
      </div>

      <input
        id={`${uid}tier`}
        type="range"
        min={0}
        max={PLAN_TIERS.length - 1}
        step={1}
        value={tierIndex}
        aria-valuetext={`${emails} emails a month`}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-7 w-full cursor-pointer appearance-none bg-transparent focus-visible:outline-none [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rotate-45 [&::-moz-range-thumb]:rounded-[2px] [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-red [&::-moz-range-track]:h-[1.5px] [&::-moz-range-track]:bg-ink [&::-webkit-slider-runnable-track]:h-[1.5px] [&::-webkit-slider-runnable-track]:bg-ink [&::-webkit-slider-thumb]:-mt-2 [&::-webkit-slider-thumb]:size-[18px] [&::-webkit-slider-thumb]:rotate-45 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-[2px] [&::-webkit-slider-thumb]:bg-red focus-visible:[&::-webkit-slider-thumb]:shadow-[0_0_0_5px_var(--red-soft)]"
      />

      <div aria-hidden className="flex justify-between px-0.5 font-mono text-muted text-xs">
        {TICK_LABELS.map((tick) => (
          <span key={tick}>{tick}</span>
        ))}
      </div>
    </div>
  );
}
