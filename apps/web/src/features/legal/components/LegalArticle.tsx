import { SITE } from '@leadoko/ui/constants/site';
import type { ReactNode } from 'react';

/** Title, last-updated line and the readable column every legal page shares. */
export default function LegalArticle({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="grid max-w-[68ch] gap-3.5 text-[17px] leading-[1.65] [&_li]:text-muted [&_p]:text-muted">
      <h1 className="font-heading font-extrabold mb-1 text-[clamp(34px,5vw,56px)] leading-[1.05]">{title}</h1>
      <p className="font-mono text-[13px]">Last updated: {SITE.legalUpdated}</p>
      {children}
    </article>
  );
}

/** A section heading inside a legal page. */
export function LegalHeading({ children }: { children: ReactNode }) {
  return <h2 className="mt-[22px] font-bold text-[19px] text-ink">{children}</h2>;
}

export function LegalList({ items }: { items: readonly string[] }) {
  return (
    <ul className="grid gap-1.5 pl-[22px]">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}
