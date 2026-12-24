'use client';

import { MailIcon, TickIcon } from '@leadoko/ui/components/icons';
import { cn } from '@leadoko/ui/utils/cn';
import { useSeen } from '@/components/motion/useSeen';
import { PROVIDERS } from '@/constants/content';

/** Provider chips that switch to "Connected" one after another. */
export default function ConnectMini() {
  const { ref, seen, reduced } = useSeen();

  return (
    <div ref={ref} className="flex flex-wrap gap-2.5">
      {PROVIDERS.map((name, index) => (
        <span
          key={name}
          className={cn(
            'inline-flex items-center gap-2 rounded-full border px-3.5 py-2 font-medium text-sm transition-[opacity,transform,background-color,border-color] duration-500',
            seen ? 'translate-y-0 border-ok/40 bg-ok-soft opacity-100' : 'translate-y-2 border-line bg-canvas opacity-0'
          )}
          style={{ transitionDelay: reduced ? '0ms' : `${index * 160}ms` }}
        >
          <MailIcon className="size-4 text-brand" />
          {name}
          <TickIcon className="size-3.5 stroke-[2.6] text-ok-ink" />
        </span>
      ))}
    </div>
  );
}
