import type { ReactNode } from 'react';

/** Codes, ids and queue names, in the mono font. */
export default function Mono({ children }: { children: ReactNode }) {
  return <span className="font-mono text-[14.5px]">{children}</span>;
}
