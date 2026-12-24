'use client';

import { usePathname } from 'next/navigation';
import { Suspense } from 'react';
import { ChevronRightIcon } from '../icons';

/** The page's place as a short trail: `Campaigns › New`. Ids in the path are cut short. */
export default function TopBarCrumbs() {
  return (
    <Suspense fallback={<span className="min-w-0 flex-1" />}>
      <Crumbs />
    </Suspense>
  );
}

// Short words a path writes in lower case that people read in capitals.
const ACRONYMS = new Set(['api', 'dns', 'imap', 'smtp']);

const shorten = (segment: string) => {
  const text = decodeURIComponent(segment)
    .split('-')
    .map((word) => (ACRONYMS.has(word) ? word.toUpperCase() : word))
    .join(' ');
  const short = text.length > 18 ? `${text.slice(0, 8)}…` : text;
  return short.charAt(0).toUpperCase() + short.slice(1);
};

function Crumbs() {
  const segments = usePathname().split('/').filter(Boolean);

  return (
    <nav
      aria-label="Breadcrumb"
      className="flex min-w-0 flex-1 items-center truncate font-medium text-[13px] text-muted max-[760px]:hidden"
    >
      {segments.length === 0
        ? 'Home'
        : segments.map((segment, index) => (
            <span key={index} className="inline-flex items-center">
              {index > 0 ? <ChevronRightIcon className="mx-1 size-3.5 text-line-focus" /> : null}
              <span className={index === segments.length - 1 ? 'text-ink' : undefined}>{shorten(segment)}</span>
            </span>
          ))}
    </nav>
  );
}
