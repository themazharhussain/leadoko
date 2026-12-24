'use client';

import type { ComponentProps } from 'react';
import { controlClasses } from './controlStyles';
import { useFieldControl } from './fieldContext';

type InputProps = ComponentProps<'input'> & {
  invalid?: boolean;
};

export default function Input({ invalid = false, className, ...props }: InputProps) {
  const field = useFieldControl(props.id, invalid, props['aria-describedby']);

  return (
    <input
      {...props}
      aria-invalid={field.invalid || undefined}
      aria-describedby={field['aria-describedby']}
      className={controlClasses(field.invalid, className)}
    />
  );
}
