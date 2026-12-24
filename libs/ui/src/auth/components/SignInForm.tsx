'use client';

import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import Button from '../../components/ui/Button';
import { ROUTES } from '../../constants/routes';
import { useFormState } from '../../hooks/useFormState';
import { errorMessage } from '../../utils/apiClient';
import { signInSchema } from '../schemas';
import { requestSignInLink } from '../services/authApi';
import { AuthIntro } from './AuthLayout';
import CheckYourEmail from './CheckYourEmail';
import WorkEmailField from './WorkEmailField';

/** No passwords: type your email, open the link we send. */
export default function SignInForm() {
  const form = useFormState(signInSchema, { email: '' });
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [sentTo, setSentTo] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFailure(undefined);
    const values = form.validate();
    if (!values) return;

    setSubmitting(true);
    try {
      await requestSignInLink(values);
      setSentTo(values.email);
    } catch (error) {
      setFailure(errorMessage(error, 'We couldn’t send your sign-in link. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (sentTo) return <CheckYourEmail email={sentTo} signingIn onChangeEmail={() => setSentTo(null)} />;

  return (
    <form noValidate onSubmit={handleSubmit} className="grid gap-7">
      <AuthIntro title="Sign in">We’ll email you a link. No password to remember.</AuthIntro>

      {/* A failed send shows under the email box, like any other problem with it, so the form keeps its spacing. */}
      <WorkEmailField error={form.errors.email ?? failure} {...form.bind('email')} />

      <Button type="submit" loading={submitting} className="w-full">
        Email me a sign-in link
      </Button>

      <p className="text-muted text-sm">
        New to Leadoko? <Link href={ROUTES.signUp}>Start a free trial</Link>
      </p>
    </form>
  );
}
