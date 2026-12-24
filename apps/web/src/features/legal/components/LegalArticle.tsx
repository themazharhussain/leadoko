import { SITE } from '@leadoko/ui/constants/site';
import type { ReactNode } from 'react';

/** Title, last-updated line and the readable column every legal page shares. */
export default function LegalArticle({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="grid max-w-[68ch] gap-3.5 text-[17px] leading-[1.65] [&_li]:text-muted [&_p]:text-muted">
      <h1 className="font-bold font-heading text-[clamp(36px,5vw,60px)] leading-[1.04] tracking-[-0.04em]">{title}</h1>
      <p className="mb-3 border-line border-b pb-6 text-[15px]">Last updated: {SITE.legalUpdated}</p>
      {children}
    </article>
  );
}

/** A section heading inside a legal page. */
export function LegalHeading({ children }: { children: ReactNode }) {
  return <h2 className="mt-7 font-bold font-heading text-[23px] text-ink leading-tight">{children}</h2>;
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
