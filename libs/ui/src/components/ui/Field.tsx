import { type ReactNode, useId } from 'react';
import { cn } from '../../utils/cn';
import FieldError from './FieldError';
import { FieldContext } from './fieldContext';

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

/**
 * Label + control + hint + error, spaced the same everywhere. An `Input`, `TextArea` or `Select` inside whose id is
 * `htmlFor` gets the red border, `aria-invalid` and `aria-describedby` for the error and hint by itself.
 */
export default function Field({ htmlFor, label, note, hint, error, className, children }: FieldProps) {
  const hintId = `${useId()}-hint`;
  const errorId = `${htmlFor}-error`;
  const describedBy = [hint ? hintId : '', error ? errorId : ''].filter(Boolean);

  return (
    <FieldContext value={{ id: htmlFor, error, describedBy }}>
      <div className={cn('grid min-w-0 content-start gap-2', className)}>
        <label htmlFor={htmlFor} className="font-bold text-[15px]">
          {label}
          {note ? <small className="ml-1 font-normal text-muted text-sm">({note})</small> : null}
        </label>

        {children}

        {hint ? (
          <span id={hintId} className="text-muted text-sm">
            {hint}
          </span>
        ) : null}
        <FieldError id={errorId} message={error} />
      </div>
    </FieldContext>
  );
}
