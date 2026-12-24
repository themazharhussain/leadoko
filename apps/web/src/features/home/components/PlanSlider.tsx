import { PLAN_TIERS } from '@leadoko/ui/constants/pricing';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useId } from 'react';

type PlanSliderProps = {
  tierIndex: number;
  onChange: (index: number) => void;
};

const TICK_LABELS = ['1k', '2.5k', '5k', '10k', '25k'] as const;

/** Emails-a-month slider: a quiet track with the brand-blue diamond as the thumb. */
export default function PlanSlider({ tierIndex, onChange }: PlanSliderProps) {
  const emails = formatNumber(PLAN_TIERS[tierIndex]);
  const uid = useId();

  return (
    <div className="grid gap-3">
      <div className="flex justify-between gap-3 text-base">
        <label htmlFor={`${uid}tier`}>Emails sent a month</label>
        <output htmlFor={`${uid}tier`} className="font-bold tabular-nums">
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
        className="h-11 w-full cursor-pointer appearance-none bg-transparent focus-visible:outline-none [&::-moz-range-thumb]:size-5 [&::-moz-range-thumb]:rotate-45 [&::-moz-range-thumb]:rounded-[2px] [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-brand [&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-line [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-line [&::-webkit-slider-thumb]:-mt-[9px] [&::-webkit-slider-thumb]:size-[22px] [&::-webkit-slider-thumb]:rotate-45 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-[2px] [&::-webkit-slider-thumb]:bg-brand focus-visible:[&::-webkit-slider-thumb]:outline-2 focus-visible:[&::-webkit-slider-thumb]:outline-focus focus-visible:[&::-webkit-slider-thumb]:outline-offset-2 focus-visible:[&::-moz-range-thumb]:outline-2 focus-visible:[&::-moz-range-thumb]:outline-focus focus-visible:[&::-moz-range-thumb]:outline-offset-2"
      />

      <div aria-hidden className="flex justify-between px-0.5 text-[13px] text-muted">
        {TICK_LABELS.map((tick) => (
          <span key={tick}>{tick}</span>
        ))}
      </div>
    </div>
  );
}
