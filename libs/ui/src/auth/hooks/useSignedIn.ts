'use client';

import { useEffect } from 'react';
import { ROUTES } from '../../constants/routes';
import { ApiError } from '../../utils/apiClient';
import { homeFor, type Me } from '../services/meApi';
import { useMe } from './useMe';
import { useRedirect } from './useRedirect';
import { clearSessionHint, saveSessionHint } from './useSessionHint';

/**
 * The signed-in person for a dashboard. No session (401) sends them to sign in;
 * any other failure comes back as `error`. Guards are a convenience; the API checks every request.
 */
export function useSignedIn(redirectTo: (me: Me) => string | null) {
  const { data: me, error } = useMe();
  const signedOut = error instanceof ApiError && error.status === 401;
  const target = signedOut ? ROUTES.signIn : me ? redirectTo(me) : null;
  useRedirect(target);

  // A dashboard that loaded tells the public pages this browser is signed in; a refused session takes that back.
  const home = me ? homeFor(me) : null;
  useEffect(() => {
    if (home) saveSessionHint(home);
    else if (signedOut) clearSessionHint();
  }, [home, signedOut]);

  return { me: target ? undefined : me, error: signedOut ? null : error };
}
