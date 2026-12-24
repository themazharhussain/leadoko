import { cn } from '../../utils/cn';

type SpinnerProps = {
  className?: string;
  label?: string;
};

/** The ONE spinner. Size it with `size-*`; it inherits the text colour. */
export default function Spinner({ className, label = 'Loading' }: SpinnerProps) {
  return (
    <span
      role="status"
      aria-label={label}
      className={cn(
        'inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent',
        className
      )}
    />
  );
}
