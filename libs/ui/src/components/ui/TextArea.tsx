'use client';

import type { ComponentProps } from 'react';
import { cn } from '../../utils/cn';
import { controlClasses } from './controlStyles';
import { useFieldControl } from './fieldContext';

type TextAreaProps = ComponentProps<'textarea'> & {
  invalid?: boolean;
};

export default function TextArea({ invalid = false, className, ...props }: TextAreaProps) {
  const field = useFieldControl(props.id, invalid, props['aria-describedby']);

  return (
    <textarea
      {...props}
      aria-invalid={field.invalid || undefined}
      aria-describedby={field['aria-describedby']}
      className={controlClasses(field.invalid, cn('min-h-[90px] resize-y leading-[1.55]', className))}
    />
  );
}
