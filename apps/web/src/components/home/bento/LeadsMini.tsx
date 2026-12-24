'use client';

import { TickIcon } from '@leadoko/ui/components/icons';
import { cn } from '@leadoko/ui/utils/cn';
import { useEffect, useState } from 'react';
import { useSeen } from '@/components/motion/useSeen';
import { EXAMPLE_LEADS } from '@/constants/content';

/** Leads appear as "Checking" and tick over to "Verified" one by one once the card is on screen. */
export default function LeadsMini() {
  const { ref, seen, reduced } = useSeen();
  const [verified, setVerified] = useState(reduced ? EXAMPLE_LEADS.length : 0);

  useEffect(() => {
    if (!seen || reduced) {
      if (reduced) setVerified(EXAMPLE_LEADS.length);
      return;
    }
    const timer = window.setInterval(() => setVerified((count) => Math.min(count + 1, EXAMPLE_LEADS.length)), 900);

    return () => window.clearInterval(timer);
  }, [seen, reduced]);

  return (
    <div ref={ref} className="grid gap-2">
      {EXAMPLE_LEADS.map((lead, index) => {
        const done = index < verified;
        return (
          <div
            key={lead.email}
            className={cn(
              'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-line bg-canvas px-3 py-2 transition-[opacity,transform] duration-500',
              seen ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0'
            )}
            style={{ transitionDelay: reduced ? '0ms' : `${index * 120}ms` }}
          >
            <div className="min-w-0">
              <div className="truncate font-medium text-[13px]">
                {lead.name} <span className="font-normal text-muted">· {lead.role}</span>
              </div>
              <div className="truncate font-mono text-muted text-xs">{lead.email}</div>
            </div>
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2 py-px font-medium text-xs transition-colors duration-300',
                done ? 'border-ok/35 bg-ok-soft text-ok-ink' : 'border-line text-muted'
              )}
            >
              {done ? <TickIcon className="size-3.5 stroke-[2.6]" /> : null}
              {done ? 'Verified' : 'Checking'}
            </span>
          </div>
        );
      })}
    </div>
  );
}
