'use client';

import { type ReactNode, useEffect, useRef } from 'react';
import { cn } from '../../utils/cn';

type PopoverProps = {
  open: boolean;
  onClose: () => void;
  /** The button that opens it. It stays in the page; the panel hangs under it. */
  trigger: ReactNode;
  children: ReactNode;
  /** Which edge of the trigger the panel lines up with. */
  align?: 'start' | 'end';
  /** Opens upwards, for a trigger at the foot of the page. */
  above?: boolean;
  className?: string;
};

/** A small floating panel under its trigger. Closes on Escape or a click outside. Mount-free: the panel renders only while open. */
export default function Popover({
  open,
  onClose,
  trigger,
  children,
  align = 'start',
  above = false,
  className,
}: PopoverProps) {
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  return (
    <span ref={root} className="relative inline-block max-w-full">
      {trigger}
      {open ? (
        <div
          className={cn(
            'absolute z-30 min-w-full rounded-lg border border-line bg-raised p-1 shadow-lift',
            above ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
            align === 'end' ? 'right-0' : 'left-0',
            className
          )}
        >
          {children}
        </div>
      ) : null}
    </span>
  );
}
