import Container from '@leadoko/ui/components/layout/Container';
import { cn } from '@leadoko/ui/utils/cn';
import type { ReactNode } from 'react';
import { KITE_ATTR } from '../kite/selectors';

/** One section of the home page, in the page column. */
export default function PageSection({
  id,
  className,
  children,
}: {
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className={cn('scroll-mt-16 py-14 min-[860px]:py-20', className)}>
      <Container>{children}</Container>
    </section>
  );
}

/**
 * A knot on the kite line, in the margin left of its nearest `relative` parent. It turns orange once the page has
 * scrolled past it. The last one ends the line with an anchor.
 */
export function LineKnot({ end = false, className }: { end?: boolean; className?: string }) {
  return (
    <span
      {...{ [KITE_ATTR.knot]: '' }}
      aria-hidden
      className={cn(
        'absolute top-2 -left-[12.5px] size-[9px] rounded-full border-[1.5px] border-ink bg-sky transition-colors duration-300 data-on:border-accent data-on:bg-accent min-[1280px]:-left-10 min-[1280px]:size-[11px]',
        end &&
          'min-[1280px]:-left-[46px] min-[1280px]:size-[23px] min-[1280px]:border-[6px] min-[1280px]:data-on:bg-sky',
        className
      )}
    />
  );
}

/** The kite's word for a part of the page and what it means: "Launch, step 1". */
export function LineLabel({ label, sublabel }: { label: string; sublabel: string }) {
  return (
    <p className="font-bold font-heading text-[15px] leading-tight">
      {label} <span className="ml-1 font-body font-normal text-muted">{sublabel}</span>
    </p>
  );
}

/** The top of a section: its knot on the line, its label and a big title. */
export function SectionHeading({ label, sublabel, title }: { label: string; sublabel: string; title: string }) {
  return (
    <header className="relative grid max-w-[20ch] gap-4 text-[clamp(32px,4.6vw,56px)]">
      <LineKnot />
      <LineLabel label={label} sublabel={sublabel} />
      <SectionTitle>{title}</SectionTitle>
    </header>
  );
}

export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2
      className={cn(
        'font-bold font-heading text-[clamp(32px,4.6vw,56px)] leading-[1.04] tracking-[-0.04em]',
        className
      )}
    >
      {children}
    </h2>
  );
}
