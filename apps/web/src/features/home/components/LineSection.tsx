'use client';

import { cn } from '@leadoko/ui/utils/cn';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { KITE_ATTR } from '../kite/selectors';

type LineSectionProps = {
  id?: string;
  label: string;
  sublabel: string;
  /** The last section ends the line with an anchor instead of a knot. */
  end?: boolean;
  children: ReactNode;
};

/**
 * One section hanging off the kite line: knot, label, then the content.
 * Sections that start below the fold ease in the first time they're reached.
 */
export default function LineSection({ id, label, sublabel, end = false, children }: LineSectionProps) {
  const ref = useRef<HTMLElement>(null);
  const revealed = useRevealBelowFold(ref);

  return (
    <section
      ref={ref}
      id={id}
      className="grid scroll-mt-6 grid-cols-[28px_minmax(0,1fr)] gap-y-4 py-16 min-[860px]:grid-cols-[24px_176px_minmax(0,1fr)] min-[860px]:gap-y-0 min-[860px]:py-24"
    >
      <span
        {...{ [KITE_ATTR.knot]: '' }}
        className={cn(
          'col-start-1 row-start-1 justify-self-center rounded-full border-[1.5px] border-ink bg-sky [transition:background_.3s_ease,border-color_.3s_ease,transform_.6s_cubic-bezier(.3,1.7,.5,1)_.1s] data-on:border-red data-on:bg-red',
          end
            ? "mt-1 grid size-6 place-items-center after:size-2 after:rounded-full after:bg-ink after:content-[''] data-on:after:bg-white"
            : 'mt-[9px] size-[13px]',
          !revealed && 'scale-40'
        )}
      />

      <div className="font-heading font-extrabold col-start-2 row-start-1 pt-1 pl-2 font-bold text-[13px] uppercase tracking-[0.14em] min-[860px]:pl-4">
        {label}
        <span className="ml-2 inline font-mono font-normal text-muted text-xs normal-case tracking-[0.04em] min-[860px]:mt-0.5 min-[860px]:ml-0 min-[860px]:block">
          {sublabel}
        </span>
      </div>

      <div
        className={cn(
          'col-start-2 row-start-2 grid min-w-0 max-w-[760px] gap-[22px] transition-[transform,opacity] duration-800 ease-[cubic-bezier(0.2,0.8,0.2,1)] min-[860px]:col-start-3 min-[860px]:row-start-1',
          !revealed && 'translate-y-[22px] opacity-20'
        )}
      >
        {children}
      </div>
    </section>
  );
}

/** True at once for sections already on screen; for the rest, true once they scroll into view. */
function useRevealBelowFold(ref: RefObject<HTMLElement | null>): boolean {
  const [revealed, setRevealed] = useState(true);

  useEffect(() => {
    const element = ref.current;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!element || reducedMotion || element.getBoundingClientRect().top <= window.innerHeight) return;

    setRevealed(false);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setRevealed(true);
        observer.disconnect();
      },
      { rootMargin: '0px 0px -12% 0px' }
    );
    observer.observe(element);

    return () => observer.disconnect();
  }, [ref]);

  return revealed;
}

export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2 className={cn('font-heading font-extrabold text-[clamp(30px,4.4vw,56px)] leading-[1.02]', className)}>
      {children}
    </h2>
  );
}

export function SectionLede({ children }: { children: ReactNode }) {
  return <p className="max-w-[600px] text-[19px] text-muted">{children}</p>;
}

/** Small supporting paragraph (notes under pricing, "below is the real dashboard"). */
export function SectionNote({ children }: { children: ReactNode }) {
  return <p className="text-[15px] text-muted">{children}</p>;
}
