'use client';

import { type ReactNode, useEffect, useId, useRef } from 'react';
import { cn } from '../../utils/cn';
import { ArrowLeftIcon } from '../icons';
import Button from './Button';

export type SheetProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Before the title, e.g. an avatar. */
  leading?: ReactNode;
  /** Shows a Back button for windows with several screens. */
  onBack?: () => void;
  onClose: () => void;
  /** While true (a payment going through), Close, Escape and a click outside do nothing. */
  locked?: boolean;
  footer?: ReactNode;
  children: ReactNode;
};

const PLACEMENT = {
  side: 'inset-y-0 right-0 w-[min(520px,100%)] border-l',
  sideWide: 'inset-y-0 right-0 w-[min(620px,100%)] border-l',
  centre:
    'top-1/2 left-1/2 max-h-[calc(100dvh-32px)] w-[min(620px,calc(100%-24px))] -translate-x-1/2 -translate-y-1/2 rounded-2xl border',
  centreWide:
    'top-1/2 left-1/2 max-h-[calc(100dvh-32px)] w-[min(760px,calc(100%-24px))] -translate-x-1/2 -translate-y-1/2 rounded-2xl border',
} as const;

/**
 * The base of Drawer and Modal: a native modal <dialog>, so focus stays inside,
 * Escape closes it and the page behind can't be reached. Mount it to open it.
 */
export default function Sheet({
  placement,
  title,
  subtitle,
  leading,
  onBack,
  onClose,
  locked = false,
  footer,
  children,
}: SheetProps & { placement: keyof typeof PLACEMENT }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    return () => {
      dialog?.close();
      opener?.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Only the dialog's own cancel (Escape) closes it. A file picker dismissed inside it fires a "cancel" that
        // bubbles up here too, and must leave the window open.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        if (!locked) onClose();
      }}
      className="fixed inset-0 m-0 size-full max-h-none max-w-none overflow-hidden bg-transparent p-0 text-ink backdrop:bg-transparent"
    >
      <section className={cn('fixed z-[1] flex flex-col border-line bg-panel shadow-lift', PLACEMENT[placement])}>
        <header className="flex shrink-0 items-start gap-3 border-line border-b px-[22px] py-5">
          {onBack ? (
            <Button variant="ghost" size="sm" onClick={onBack}>
              <ArrowLeftIcon className="size-4" />
              Back
            </Button>
          ) : null}
          {leading}
          <div className="min-w-0 self-center">
            <h2 id={titleId} className="font-bold font-heading text-[21px] leading-tight [overflow-wrap:anywhere]">
              {title}
            </h2>
            {subtitle ? <p className="mt-1 text-muted">{subtitle}</p> : null}
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} disabled={locked} className="ml-auto">
            Close
          </Button>
        </header>
        <div className="grid min-h-0 flex-1 content-start gap-[22px] overflow-y-auto p-[22px] max-[600px]:p-[18px]">
          {children}
        </div>
        {footer ? (
          <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-line border-t px-[22px] py-4">
            {footer}
          </footer>
        ) : null}
      </section>
      {/* After the window in the page order, so the window's own buttons get focus first. */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        onClick={locked ? undefined : onClose}
        className="fixed inset-0 size-full cursor-default bg-scrim"
      />
    </dialog>
  );
}
