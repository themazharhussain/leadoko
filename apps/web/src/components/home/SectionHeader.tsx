import Container from '@leadoko/ui/components/layout/Container';
import { cn } from '@leadoko/ui/utils/cn';
import type { ReactNode } from 'react';
import { Reveal } from '@/components/motion/Reveal';

/** One section of the home page, in the page column. */
export function PageSection({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} className={cn('scroll-mt-4 py-16 min-[860px]:py-24', className)}>
      <Container>{children}</Container>
    </section>
  );
}

/** A small label, a big serif title (wrap one word in <em> for the italic accent) and an optional intro. */
export function SectionHeader({
  eyebrow,
  title,
  intro,
  center = true,
}: {
  eyebrow: string;
  title: ReactNode;
  intro?: string;
  center?: boolean;
}) {
  return (
    <Reveal
      className={cn(
        'mb-12 grid gap-4 min-[860px]:mb-16',
        center && 'mx-auto max-w-[760px] justify-items-center text-center'
      )}
    >
      <span className="eyebrow rounded-full bg-brand-soft px-3 py-1.5 text-brand-strong">{eyebrow}</span>
      <h2 className="font-normal font-serif-display text-[clamp(34px,4.6vw,56px)] leading-[1.06] [&_em]:text-brand [&_em]:italic">
        {title}
      </h2>
      {intro ? <p className="max-w-[56ch] text-lg text-muted">{intro}</p> : null}
    </Reveal>
  );
}
