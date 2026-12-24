import type { ReactNode } from 'react';
import Container from './Container';

/** The bar's frame: slim, sticky and translucent over the page, with a hairline under it and a blur behind. */
export default function SiteHeaderBar({ children }: { children: ReactNode }) {
  return (
    <header className="sticky top-[env(safe-area-inset-top)] z-40 border-line border-b bg-canvas/70 text-ink backdrop-blur-md">
      <Container className="flex h-14 items-center justify-between gap-4 min-[860px]:grid min-[860px]:grid-cols-[1fr_auto_1fr]">
        {children}
      </Container>
    </header>
  );
}
