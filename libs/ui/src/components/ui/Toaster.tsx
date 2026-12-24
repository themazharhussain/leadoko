'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { cn } from '../../utils/cn';
import { getCurrentToast, subscribeToToasts } from '../../utils/toast';

/** Renders the current toast. Mounted once in the root layout; call `showToast` to use it. */
export default function Toaster() {
  const toast = useSyncExternalStore(subscribeToToasts, getCurrentToast, () => null);
  const box = useRef<HTMLDivElement>(null);

  // Modals are native <dialog>s in the browser's top layer, above any z-index. The toast is a popover so it joins
  // that layer, and is shown again for each toast so it lands above whichever modal is open now.
  useEffect(() => {
    const element = box.current;
    if (!element?.showPopover) return;
    if (element.matches(':popover-open')) element.hidePopover();
    if (toast) element.showPopover();
  }, [toast]);

  return (
    // Bottom centre, clear of the phone's home bar; never wider than the screen minus the gutters. The popover's own
    // browser styles (centred, border, background) are reset so it looks as it did.
    <div
      ref={box}
      popover="manual"
      aria-live="polite"
      className="pointer-events-none fixed top-auto right-auto bottom-[max(20px,env(safe-area-inset-bottom))] left-1/2 m-0 flex w-max max-w-[calc(100vw-32px)] -translate-x-1/2 justify-center overflow-visible border-0 bg-transparent p-0 text-center"
    >
      {toast ? (
        <div
          key={toast.id}
          className={cn(
            'animate-toast-in rounded-lg bg-ink px-4 py-[11px] text-canvas text-sm shadow-[0_10px_30px_-10px_rgba(0,0,0,0.4)]',
            toast.tone === 'error' && 'bg-warn'
          )}
        >
          {toast.message}
        </div>
      ) : null}
    </div>
  );
}
