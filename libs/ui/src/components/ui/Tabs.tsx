'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, Suspense } from 'react';
import { cn } from '../../utils/cn';

export type TabLink = {
  href: string;
  label: string;
  /** A small count after the label. */
  count?: ReactNode;
  /** Amber count: something here needs a look. */
  attention?: boolean;
  /** Other paths that also make this tab current (a page reached from inside it). */
  activeFor?: readonly string[];
};

type TabsProps = {
  items: readonly TabLink[];
  /** Names the group for screen readers: "Settings". */
  label: string;
};

/**
 * Tabs that are links, one page each. The current one comes from the URL; under
 * a dynamic segment that isn't known while prerendering, so tabs prerender
 * unselected and the selection streams in behind Suspense.
 */
export default function Tabs(props: TabsProps) {
  return (
    <Suspense fallback={<TabRow {...props} pathname={null} />}>
      <CurrentTabRow {...props} />
    </Suspense>
  );
}

function CurrentTabRow(props: TabsProps) {
  return <TabRow {...props} pathname={usePathname()} />;
}

const isCurrent = (item: TabLink, pathname: string | null) =>
  pathname !== null && (item.href === pathname || Boolean(item.activeFor?.includes(pathname)));

function TabRow({ items, label, pathname }: TabsProps & { pathname: string | null }) {
  return (
    // The bottom line is an inset shadow, so the current tab's underline covers it without sticking out of the
    // row, which would give the row a vertical scrollbar. It still scrolls sideways on a phone.
    <nav
      aria-label={label}
      className="flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--color-line)]"
    >
      {items.map((item) => {
        const current = isCurrent(item, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'inline-flex h-9 items-center gap-2 whitespace-nowrap border-b-2 px-3 font-medium text-[13px] no-underline',
              current ? 'border-brand text-ink' : 'border-transparent text-muted hover:text-ink'
            )}
          >
            {item.label}
            {item.count ? (
              <span
                className={cn(
                  'inline-grid h-[18px] min-w-[18px] place-items-center rounded-full px-1.5 font-mono text-[11px] tabular-nums',
                  // The design's hover grey vanished on the page background; the line grey keeps it readable.
                  item.attention ? 'bg-warn-soft text-warn-ink' : 'bg-raised text-ink'
                )}
              >
                {item.count}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
