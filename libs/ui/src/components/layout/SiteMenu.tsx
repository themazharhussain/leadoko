'use client';

import { type MouseEvent, type ReactNode, useId, useRef } from 'react';
import { MenuIcon } from '../icons';

/** The phone menu. A native popover: Escape and a tap outside close it, and focus goes back to the button. */
export default function SiteMenu({ children }: { children: ReactNode }) {
  const id = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  // A link to a section of this same page doesn't load anything, so the menu has to close itself.
  const closeOnLink = (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest('a')) panelRef.current?.hidePopover();
  };

  return (
    <span className="min-[860px]:hidden">
      <button
        type="button"
        popoverTarget={id}
        aria-label="Menu"
        className="grid size-8 place-items-center rounded-md border border-line text-ink"
      >
        <MenuIcon className="size-4 stroke-[1.8]" />
      </button>
      {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: the links inside take the click and the keyboard; this only hears that one was used. */}
      <div
        ref={panelRef}
        id={id}
        popover="auto"
        onClick={closeOnLink}
        className="fixed inset-x-3 top-[calc(60px+env(safe-area-inset-top))] bottom-auto m-0 w-auto rounded-xl border border-line bg-raised p-1.5 text-ink shadow-lift backdrop:bg-night/60"
      >
        <nav aria-label="Menu" className="grid">
          {children}
        </nav>
      </div>
    </span>
  );
}
