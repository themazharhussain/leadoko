'use client';

import { TickIcon } from '@leadoko/ui/components/icons';
import { SAFE_DAILY_PER_MAILBOX } from '@leadoko/ui/constants/pricing';
import { cn } from '@leadoko/ui/utils/cn';
import { motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import CountUp from '@/components/motion/CountUp';
import type { Preview } from '@/hooks/useLaunchSimulation';

const STEPS = [
  'Found the companies',
  'Picked the right person at each',
  'Verified every email address',
  'Sending from your inboxes',
] as const;

/** Looks like the real app's campaign card: what it's for, the numbers, and the steps ticking off. */
export default function CampaignPreview({ preview }: { preview: Preview }) {
  const sending = preview.state === 'Sending';
  const reduced = useReducedMotion();

  return (
    <div className="grid gap-4 rounded-2xl border border-line bg-panel p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="block text-muted text-xs">Your campaign</span>
          <b className="block truncate font-heading font-semibold text-base leading-snug">{preview.title}</b>
        </div>
        <span
          className={cn(
            'shrink-0 rounded-full px-2.5 py-1 font-semibold text-xs',
            sending ? 'bg-ok-soft text-ok-ink' : 'bg-brand-soft text-brand-strong'
          )}
        >
          {preview.state}
        </span>
      </div>

      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-line">
        <motion.div
          className="h-full origin-left rounded-full bg-brand"
          initial={false}
          animate={{ scaleX: preview.stepsDone / STEPS.length }}
          transition={reduced ? { duration: 0 } : { duration: 0.7, ease: 'easeOut' }}
        />
      </div>

      <dl className="grid grid-cols-3 divide-x divide-line rounded-xl border border-line">
        <PreviewStat label="companies" value={<CountUp value={preview.organisations} duration={0.8} />} />
        <PreviewStat label="people" value={<CountUp value={preview.people} duration={0.8} />} />
        <PreviewStat label="emails a day, each inbox" value={SAFE_DAILY_PER_MAILBOX} />
      </dl>

      <ol className="grid gap-2 text-[13.5px] text-muted">
        {STEPS.map((step, index) => {
          const done = index < preview.stepsDone;
          return (
            <li
              key={step}
              className={cn('flex items-center gap-2.5 transition-colors duration-300', done && 'text-ink')}
            >
              <TickIcon
                className={cn(
                  'size-[18px] rounded-full border-[1.5px] border-line p-[3px] text-transparent transition-all duration-300',
                  done && 'border-ok bg-ok text-white'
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
    <div className="grid min-w-0 content-start px-3 py-2.5">
      <dt className="order-last text-[11px] text-muted leading-snug">{label}</dt>
      <dd className="font-mono font-semibold text-xl tabular-nums tracking-tight">{value}</dd>
    </div>
  );
}
