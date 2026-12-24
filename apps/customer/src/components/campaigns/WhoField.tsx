import Field from '@leadoko/ui/components/ui/Field';
import TextArea from '@leadoko/ui/components/ui/TextArea';
import { useId } from 'react';

/** The API plans from at least this many characters. */
export const WHO_MIN = 10;

type WhoFieldProps = {
  value: string;
  onChange: (value: string) => void;
  label: string;
  hint: string;
  error?: string;
};

/** Who the campaign should reach, in plain words. Leadoko finds those people every working morning. */
export default function WhoField({ value, onChange, label, hint, error }: WhoFieldProps) {
  const id = useId();
  return (
    <Field htmlFor={id} label={label} hint={hint} error={error}>
      <TextArea id={id} value={value} rows={3} onChange={(event) => onChange(event.target.value)} />
    </Field>
  );
}
