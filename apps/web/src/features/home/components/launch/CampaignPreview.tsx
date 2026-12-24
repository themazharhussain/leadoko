'use client';

import { TickIcon } from '@leadoko/ui/components/icons';
import { SAFE_DAILY_PER_MAILBOX } from '@leadoko/ui/constants/pricing';
import { cn } from '@leadoko/ui/utils/cn';
import type { ReactNode } from 'react';
import type { Preview } from '../../hooks/useLaunchSimulation';
import CountUp from './CountUp';

const STEPS = [
  'Found the organisations',
  'Picked the right person at each one',
  'Checked every email address',
  'Sending from your own inbox',
] as const;

/** Looks like the real app's campaign card: what it's for, the numbers, and the steps ticking off. */
export default function CampaignPreview({ preview }: { preview: Preview }) {
  const flying = preview.state === 'Flying';

  return (
    <div className="grid animate-rise gap-4 rounded-xl border border-line bg-panel px-5 py-[18px]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="block text-[13px] text-muted">Your campaign</span>
          <b className="block font-bold font-heading text-lg leading-[1.3] tracking-[-0.01em]">{preview.title}</b>
        </div>
        <span
          className={cn(
            'shrink-0 rounded-md px-2.5 py-[3px] font-bold text-[13px]',
            flying ? 'bg-ok-soft text-ok' : 'bg-line text-muted'
          )}
        >
          {preview.state}
        </span>
      </div>

      <dl className="grid grid-cols-3 rounded-[10px] border border-line">
        <PreviewStat
          label="organisations"
          value={<CountUp value={preview.organisations} animate={preview.counting} />}
        />
        <PreviewStat label="people to email" value={<CountUp value={preview.people} animate={preview.counting} />} />
        <PreviewStat label="emails a day" value={SAFE_DAILY_PER_MAILBOX} />
      </dl>

      <ol className="grid gap-2 font-mono text-[13.5px] text-muted">
        {STEPS.map((step, index) => {
          const done = index < preview.stepsDone;
          return (
            <li
              key={step}
              className={cn('flex items-center gap-2.5 transition-colors duration-300', done && 'text-ink')}
            >
              <TickIcon
                className={cn(
                  'size-5 rounded-full border-[1.5px] border-line p-[3px] text-transparent transition-all duration-300 [stroke-linecap:round] [stroke-linejoin:round]',
                  done && 'border-ink bg-ink text-sky'
                )}
              />
              {step}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function PreviewStat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="grid min-w-0 border-line border-l px-3.5 py-2.5 first:border-l-0 max-[520px]:px-2.5 max-[520px]:py-2">
      <dt className="order-last text-[13px] text-muted">{label}</dt>
      <dd className="font-bold font-heading text-2xl tabular-nums tracking-[-0.02em] max-[520px]:text-xl">{value}</dd>
    </div>
  );
}
