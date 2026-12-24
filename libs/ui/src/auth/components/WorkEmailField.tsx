import type { ComponentProps } from 'react';
import Field from '../../components/ui/Field';
import Input from '../../components/ui/Input';

type WorkEmailFieldProps = ComponentProps<typeof Input> & { id: string; error?: string };

/** The work email box, the same on sign in and sign up. Pass `form.bind('email')` and its error. */
export default function WorkEmailField({ id, error, ...input }: WorkEmailFieldProps) {
  return (
    <Field htmlFor={id} label="Your work email" error={error}>
      <Input
        id={id}
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="you@yourcompany.com"
        {...input}
      />
    </Field>
  );
}
