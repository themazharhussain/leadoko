import { SITE } from '@leadoko/ui/constants/site';
import type { ReactNode } from 'react';

/** Title, last-updated line and the readable prose column every legal page shares. */
export default function LegalArticle({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="grid max-w-[68ch] gap-3.5 text-base leading-[1.7] [&_li]:text-muted [&_p]:text-muted">
      <h1 className="font-display text-[clamp(32px,4.4vw,44px)] leading-[1.08]">{title}</h1>
      <p className="mb-3 border-line border-b pb-6 font-mono text-muted text-xs">Last updated: {SITE.legalUpdated}</p>
      {children}
    </article>
  );
}

/** A section heading inside a legal page. */
export function LegalHeading({ children }: { children: ReactNode }) {
  return <h2 className="mt-7 font-heading font-semibold text-xl text-ink leading-tight">{children}</h2>;
}

export function LegalList({ items }: { items: readonly string[] }) {
  return (
    <ul className="grid list-disc gap-2 pl-[22px] marker:text-line-focus">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}
