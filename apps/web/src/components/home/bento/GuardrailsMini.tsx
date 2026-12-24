'use client';

import { TickIcon } from '@leadoko/ui/components/icons';
import { SAFE_DAILY_PER_MAILBOX } from '@leadoko/ui/constants/pricing';
import { motion } from 'motion/react';
import { useSeen } from '@/components/motion/useSeen';
import { LIMITS } from '@/constants/content';

const SENT = 17;
const RULES = ['Opt-outs are never emailed again', 'Stops the moment someone replies'] as const;

/** A daily limit that fills, the sending hours on a day, and the two rules that always apply. */
export default function GuardrailsMini() {
  const { ref, seen, reduced } = useSeen();
  const fill = (to: number) => ({
    animate: { scaleX: seen ? to : 0 },
    initial: false,
    transition: reduced ? { duration: 0 } : { duration: 1.3, ease: [0.16, 1, 0.3, 1] as const },
  });

  return (
    <div ref={ref} className="grid gap-3.5">
      <div className="grid gap-1.5">
        <div className="flex justify-between text-sm">
          <span className="text-muted">Daily limit, one inbox</span>
          <b className="font-mono font-semibold tabular-nums">
            {SENT} of {SAFE_DAILY_PER_MAILBOX}
          </b>
        </div>
        <div aria-hidden className="h-2 overflow-hidden rounded-full bg-line">
          <motion.div className="h-full origin-left rounded-full bg-brand" {...fill(SENT / SAFE_DAILY_PER_MAILBOX)} />
        </div>
      </div>

      <div className="grid gap-1.5">
        <div className="flex justify-between text-sm">
          <span className="text-muted">Sending hours, weekdays</span>
          <b className="font-mono font-semibold">
            {LIMITS.hoursStart} to {LIMITS.hoursEnd}
          </b>
        </div>
        <div aria-hidden className="relative h-2 rounded-full bg-line">
          <motion.div className="absolute inset-y-0 left-1/3 w-5/12 origin-left rounded-full bg-ok" {...fill(1)} />
        </div>
      </div>

      <ul className="grid gap-1.5 text-[13.5px]">
        {RULES.map((rule) => (
          <li key={rule} className="flex items-center gap-2">
            <TickIcon className="size-4 stroke-[2.4] text-ok-ink" />
            {rule}
          </li>
        ))}
      </ul>
    </div>
  );
}
