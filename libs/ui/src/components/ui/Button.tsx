import type { ButtonHTMLAttributes } from 'react';
import { cn } from '../../utils/cn';
import { type ButtonStyleProps, buttonClasses } from './buttonStyles';
import Spinner from './Spinner';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  ButtonStyleProps & {
    /** Spins in place and keeps the button's width, so nothing around it moves. */
    loading?: boolean;
  };

export default function Button({
  variant,
  size,
  danger,
  loading = false,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, size, danger, className: cn('relative', className) })}
      {...props}
    >
      <span className={loading ? 'invisible' : 'contents'}>{children}</span>
      {loading ? <Spinner className="absolute" /> : null}
    </button>
  );
}
