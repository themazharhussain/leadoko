'use client';

import type { ReactNode } from 'react';
import PageSpinner from '../../components/ui/PageSpinner';
import { useRedirect } from '../hooks/useRedirect';
import { useSignedInHome } from '../hooks/useSignedInHome';

/**
 * Sign in and sign up: nothing but a spinner until we know who this is. Already signed in goes straight to their
 * dashboard (admin for staff) and never sees the form; signed out gets the page.
 */
export default function AuthGate({ children }: { children: ReactNode }) {
  const home = useSignedInHome();
  useRedirect(home.state === 'signed-in' ? home.home : null);

  if (home.state === 'signed-out') return children;
  return <PageSpinner label={home.state === 'checking' ? 'Checking you’re signed in' : 'Opening your dashboard'} />;
}
