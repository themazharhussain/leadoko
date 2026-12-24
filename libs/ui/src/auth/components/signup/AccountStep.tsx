'use client';

import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import Button from '../../../components/ui/Button';
import Field from '../../../components/ui/Field';
import Input from '../../../components/ui/Input';
import { ROUTES } from '../../../constants/routes';
import { useFormState } from '../../../hooks/useFormState';
import { errorMessage } from '../../../utils/apiClient';
import { capitalizeName } from '../../../utils/format';
import { type SignUpValues, signUpSchema } from '../../schemas';
import { createAccount } from '../../services/authApi';
import { AuthIntro } from '../AuthLayout';
import WorkEmailField from '../WorkEmailField';

type AccountStepProps = {
  initial: SignUpValues;
  onDone: (values: SignUpValues) => void;
};

/** Step 1: name and work email. That's all; no password, no card. */
export default function AccountStep({ initial, onDone }: AccountStepProps) {
  const form = useFormState(signUpSchema, initial);
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<string>();

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFailure(undefined);
    const values = form.validate();
    if (!values) return;

    setSubmitting(true);
    try {
      await createAccount(values);
      onDone(values);
    } catch (error) {
      setFailure(errorMessage(error, 'We couldn’t start your trial. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="grid gap-5">
      <AuthIntro title="Start your free trial">14 days free. No card needed today.</AuthIntro>

      <Field htmlFor={form.id('name')} label="Your name" error={form.errors.name}>
        <Input
          autoComplete="name"
          autoCapitalize="words"
          placeholder="Sam Taylor"
          {...form.bind('name', { format: capitalizeName })}
        />
      </Field>

      {/* A failed send shows under the email box, like any other problem with it, so the form keeps its spacing. */}
      <WorkEmailField error={form.errors.email ?? failure} {...form.bind('email')} />

      <Button type="submit" loading={submitting} className="w-full">
        Next
      </Button>

      <p className="text-muted text-sm">
        Already have an account? <Link href={ROUTES.signIn}>Sign in</Link>
      </p>
    </form>
  );
}
