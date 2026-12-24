import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';
import FieldError from './FieldError';

type FieldProps = {
  /** id of the control inside, so the label is clickable and announced. */
  htmlFor: string;
  label: ReactNode;
  /** Quiet text after the label, shown in brackets: "(optional)". */
  note?: string;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: ReactNode;
};

/** Label + control + hint + error, spaced the same everywhere. */
export default function Field({ htmlFor, label, note, hint, error, className, children }: FieldProps) {
  return (
    <div className={cn('grid min-w-0 content-start gap-2', className)}>
      <label htmlFor={htmlFor} className="font-bold text-[15px]">
        {label}
        {note ? <small className="ml-1 font-normal text-muted text-sm">({note})</small> : null}
      </label>

      {children}

      {hint ? <span className="text-muted text-sm">{hint}</span> : null}
      <FieldError id={`${htmlFor}-error`} message={error} />
    </div>
  );
}
