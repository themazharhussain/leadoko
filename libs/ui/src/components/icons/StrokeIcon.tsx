import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';
import type { IconProps } from './IconProps';

/** Base for every line icon: 24px grid, current colour, round joins. */
export default function StrokeIcon({ className, children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={cn(
        'size-[18px] shrink-0 fill-none stroke-current stroke-[1.6] [stroke-linecap:round] [stroke-linejoin:round]',
        className
      )}
      {...props}
    >
      {children}
    </svg>
  );
}
