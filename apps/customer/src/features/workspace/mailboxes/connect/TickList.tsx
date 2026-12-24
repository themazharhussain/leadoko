import { TickIcon } from '@leadoko/ui/components/icons';
import { cn } from '@leadoko/ui/utils/cn';
import type { ReactNode } from 'react';

/** A short list with green ticks: what Leadoko gets, what a list may contain. Items may hold links. */
export default function TickList({ items, className }: { items: readonly ReactNode[]; className?: string }) {
  return (
    <ul className={cn('grid gap-2 text-[15px]', className)}>
      {items.map((item, index) => (
        // The items are a fixed list that never reorders, so their place is a stable key.
        <li key={index} className="flex items-start gap-2">
          <TickIcon className="mt-0.5 size-4 flex-none stroke-[2.2] text-ok" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}
