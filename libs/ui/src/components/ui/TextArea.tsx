import type { ComponentProps } from 'react';
import { cn } from '../../utils/cn';
import { controlClasses } from './controlStyles';

type TextAreaProps = ComponentProps<'textarea'> & {
  invalid?: boolean;
};

export default function TextArea({ invalid = false, className, ...props }: TextAreaProps) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      className={controlClasses(invalid, cn('min-h-[90px] resize-y leading-[1.55]', className))}
      {...props}
    />
  );
}
