import type { ComponentProps } from 'react';
import { cn } from '../../utils/cn';
import { controlClasses } from './controlStyles';

type SelectProps = ComponentProps<'select'> & { invalid?: boolean };

/** The browser's own dropdown, dressed like every other field, with one small chevron on the right. */
export default function Select({ invalid = false, className, ...props }: SelectProps) {
  return (
    <span className="relative block min-w-0 after:pointer-events-none after:absolute after:top-1/2 after:right-4 after:size-[7px] after:-translate-y-[70%] after:rotate-45 after:border-muted after:border-r-[1.5px] after:border-b-[1.5px] after:content-['']">
      <select
        aria-invalid={invalid || undefined}
        className={controlClasses(invalid, cn('cursor-pointer appearance-none pr-10', className))}
        {...props}
      />
    </span>
  );
}
