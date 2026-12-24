'use client';

import { useState } from 'react';
import type { SignUpValues } from '../../schemas';
import AuthLayout from '../AuthLayout';
import CheckYourEmail from '../CheckYourEmail';
import AccountStep from './AccountStep';

const EMPTY: SignUpValues = { name: '', email: '' };

/**
 * Name and email, then "Check your email". The emailed link signs them in on the
 * welcome Interested page; connecting an email account needs that session, so it happens under Settings.
 */
export default function SignUpFlow() {
  // Kept after sending, so "Use a different email" brings the form back filled in.
  const [sent, setSent] = useState<SignUpValues | null>(null);
  const [editing, setEditing] = useState(true);

  const done = (values: SignUpValues) => {
    setSent(values);
    setEditing(false);
  };

  return (
    <AuthLayout>
      {sent && !editing ? (
        <CheckYourEmail email={sent.email} onChangeEmail={() => setEditing(true)} />
      ) : (
        <AccountStep initial={sent ?? EMPTY} onDone={done} />
      )}
    </AuthLayout>
  );
}
