import type { ComponentProps } from 'react';
import { controlClasses } from './controlStyles';

type InputProps = ComponentProps<'input'> & {
  invalid?: boolean;
};

export default function Input({ invalid = false, className, ...props }: InputProps) {
  return <input aria-invalid={invalid || undefined} className={controlClasses(invalid, className)} {...props} />;
}
