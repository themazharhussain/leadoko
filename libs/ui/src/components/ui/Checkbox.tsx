'use client';

import { type ComponentProps, useEffect, useRef } from 'react';
import { cn } from '../../utils/cn';

type CheckboxProps = Omit<ComponentProps<'input'>, 'type'> & {
  /** Some, not all, ticked: the header box of a list. */
  indeterminate?: boolean;
};

/** A plain tick box, big enough to hit. */
export default function Checkbox({ indeterminate = false, className, ...props }: CheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return <input ref={ref} type="checkbox" className={cn('size-5 cursor-pointer accent-ink', className)} {...props} />;
}
