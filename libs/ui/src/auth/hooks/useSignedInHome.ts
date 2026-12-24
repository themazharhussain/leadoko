'use client';

import { useEffect } from 'react';
import { homeFor } from '../services/meApi';
import { useHasSession, useMe } from './useMe';
import { clearSessionHint, saveSessionHint } from './useSessionHint';

/**
 * Where a signed-in person belongs, for pages anyone can open (home, sign in). "checking" until we know.
 * If the check itself fails (API down, a stale cookie), the visitor is treated as signed out: the sign-in form or
 * the "Sign in" link always stays reachable, and the dashboards check again for themselves.
 */
export type SignedInHome = { state: 'checking' } | { state: 'signed-out' } | { state: 'signed-in'; home: string };

export function useSignedInHome(): SignedInHome {
  const session = useHasSession();
  const me = useMe({ enabled: session.data === true });
  const home = signedInHome(session, me);

  // Keeps the browser's hint in step with the real answer. A failed check (API down) leaves it as it was: only a
  // definite "no session" clears it.
  const confirmed = home.state === 'signed-in' ? home.home : null;
  const noSession = session.data === false;
  useEffect(() => {
    if (confirmed) saveSessionHint(confirmed);
    else if (noSession) clearSessionHint();
  }, [confirmed, noSession]);

  return home;
}

function signedInHome(session: ReturnType<typeof useHasSession>, me: ReturnType<typeof useMe>): SignedInHome {
  if (session.isPending) return { state: 'checking' };
  if (session.data !== true) return { state: 'signed-out' };
  if (me.isPending) return { state: 'checking' };
  return me.data ? { state: 'signed-in', home: homeFor(me.data) } : { state: 'signed-out' };
}
