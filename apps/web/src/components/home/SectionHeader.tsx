import Container from '@leadoko/ui/components/layout/Container';
import { cn } from '@leadoko/ui/utils/cn';
import type { ReactNode } from 'react';
import { Reveal } from '@/components/motion/Reveal';

/** One section of the home page, in the page column. */
export function PageSection({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} className={cn('scroll-mt-4 py-14 min-[860px]:py-20', className)}>
      <Container>{children}</Container>
    </section>
  );
}

/** A mono label, a tight bold title (wrap one word in <em> for the violet accent) and an optional intro. */
export function SectionHeader({
  eyebrow,
  title,
  intro,
  center = false,
}: {
  eyebrow: string;
  title: ReactNode;
  intro?: string;
  center?: boolean;
}) {
  return (
    <Reveal
      className={cn(
        'mb-10 grid gap-3 min-[860px]:mb-14',
        center && 'mx-auto max-w-[760px] justify-items-center text-center'
      )}
    >
      <span className="eyebrow text-brand-strong">{eyebrow}</span>
      <h2 className="max-w-[22ch] font-display text-[clamp(30px,4vw,46px)] leading-[1.08] [&_em]:text-brand-strong [&_em]:not-italic">
        {title}
      </h2>
      {intro ? <p className="max-w-[56ch] text-base text-muted">{intro}</p> : null}
    </Reveal>
  );
}
