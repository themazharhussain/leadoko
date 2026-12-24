'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { cn } from '../../utils/cn';
import { dismissToast, getServerToasts, getToasts, subscribeToToasts, type ToastTone } from '../../utils/toast';
import { CloseIcon } from '../icons';

const TONES: Record<ToastTone, string> = {
  info: 'border-line bg-raised text-ink',
  success: 'border-ok/30 bg-ok-soft text-ok-ink',
  error: 'border-danger/30 bg-danger-soft text-danger-ink',
};

/** Renders the toast stack. Mounted once in the root layout; call `showToast` to use it. */
export default function Toaster() {
  const toasts = useSyncExternalStore(subscribeToToasts, getToasts, getServerToasts);
  const box = useRef<HTMLDivElement>(null);
  const count = toasts.length;

  // Modals are native <dialog>s in the browser's top layer, above any z-index. The stack is a popover so it joins
  // that layer, and is shown again for each change so it lands above whichever modal is open now.
  useEffect(() => {
    const element = box.current;
    if (!element?.showPopover) return;
    if (element.matches(':popover-open')) element.hidePopover();
    if (count > 0) element.showPopover();
  }, [count]);

  return (
    // Bottom right, clear of the sidebar, the top bar and the phone's home bar; never wider than the screen minus the
    // gutters. The popover's own browser styles are reset so it is just a column of cards.
    <div
      ref={box}
      popover="manual"
      className="pointer-events-none fixed top-auto right-[max(16px,env(safe-area-inset-right))] bottom-[max(16px,env(safe-area-inset-bottom))] left-auto m-0 flex w-[min(380px,calc(100vw-32px))] flex-col items-stretch gap-2 overflow-visible border-0 bg-transparent p-0"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className={cn(
            'pointer-events-auto flex animate-toast-in items-start gap-3 rounded-lg border py-2.5 pr-2 pl-4 text-sm shadow-lift',
            TONES[toast.tone]
          )}
        >
          <span className="min-w-0 flex-1 py-0.5 [overflow-wrap:anywhere]">{toast.message}</span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => dismissToast(toast.id)}
            className="grid size-7 shrink-0 place-items-center rounded-md opacity-70 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-focus"
          >
            <CloseIcon className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
