'use client';

import { cn } from '@leadoko/ui/utils/cn';
import { motion } from 'motion/react';
import { useSeen } from '@/components/motion/useSeen';
import { LIMITS } from '@/constants/content';

const POINTS = [
  { day: 1, label: 'Email' },
  ...LIMITS.followUpDays.map((day) => ({ day, label: 'Follow-up' })),
] as const;
const LAST_DAY = LIMITS.followUpDays[LIMITS.followUpDays.length - 1];

/** A timeline that draws itself: the first email, three follow-ups, and where it stops. */
export default function FollowUpsMini() {
  const { ref, seen, reduced } = useSeen();

  return (
    <div ref={ref} className="grid gap-4">
      <div className="relative h-16">
        <div aria-hidden className="absolute top-3 right-3 left-3 h-0.5 rounded-full bg-line" />
        <motion.div
          aria-hidden
          className="absolute top-3 right-3 left-3 h-0.5 origin-left rounded-full bg-brand"
          initial={false}
          animate={{ scaleX: seen ? 1 : 0 }}
          transition={reduced ? { duration: 0 } : { duration: 1.6, ease: 'easeInOut' }}
        />
        <ol className="relative flex justify-between">
          {POINTS.map((point, index) => (
            <li key={point.day} className="grid w-16 justify-items-center gap-1.5 text-center">
              <span
                className={cn(
                  'size-6 rounded-full border-2 border-brand bg-panel transition-transform duration-500',
                  seen ? 'scale-100' : 'scale-0',
                  index === 0 && 'bg-brand'
                )}
                style={{ transitionDelay: reduced ? '0ms' : `${index * 480}ms` }}
              />
              <span className="font-mono font-semibold text-xs">Day {point.day}</span>
              <span className="-mt-1 text-[11px] text-muted">{point.label}</span>
            </li>
          ))}
        </ol>
      </div>
      <p className="rounded-xl bg-brand-soft px-3.5 py-2.5 text-brand-strong text-sm">
        Sending to a person stops the moment they reply or opt out, even before day {LAST_DAY}.
      </p>
    </div>
  );
}
