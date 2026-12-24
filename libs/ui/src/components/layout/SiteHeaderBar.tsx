'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import Container from './Container';

type SiteHeaderBarProps = {
  /** The page opens on a dark hero: light text until the bar lifts off the top. */
  overHero: boolean;
  children: ReactNode;
};

/**
 * The bar's moving part. At the top of the page it is transparent over the hero; once the page scrolls it becomes a
 * floating white pill with a shadow. Its space in the page never changes, so nothing below it moves.
 */
export default function SiteHeaderBar({ overHero, children }: SiteHeaderBarProps) {
  const topRef = useRef<HTMLSpanElement>(null);
  const [floating, setFloating] = useState(false);

  useEffect(() => {
    if (!topRef.current) return;
    const observer = new IntersectionObserver(([entry]) => setFloating(!entry.isIntersecting));
    observer.observe(topRef.current);

    return () => observer.disconnect();
  }, []);

  return (
    <>
      <span ref={topRef} aria-hidden className="pointer-events-none absolute top-0 left-0 h-3 w-px" />
      <header
        data-mode={overHero && !floating ? 'dark' : floating ? 'light' : undefined}
        data-floating={floating || undefined}
        className="group/bar pointer-events-none sticky top-[env(safe-area-inset-top)] z-40 text-ink"
      >
        <Container className="flex h-[76px] items-center">
          <div className="pointer-events-auto -mx-2 flex h-[58px] flex-1 items-center justify-between gap-4 rounded-full pr-2 pl-4 transition-[background-color,box-shadow] duration-300 group-data-floating/bar:bg-panel/90 group-data-floating/bar:shadow-lift group-data-floating/bar:ring-1 group-data-floating/bar:ring-line group-data-floating/bar:backdrop-blur-md min-[860px]:grid min-[860px]:grid-cols-[1fr_auto_1fr]">
            {children}
          </div>
        </Container>
      </header>
    </>
  );
}
