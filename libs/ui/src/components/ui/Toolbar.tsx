import type { ReactNode } from 'react';

/** The row above a list: filters on the left, search on the right; wraps on phones. */
export default function Toolbar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-3">{children}</div>;
}
