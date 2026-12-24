'use client';

import { useEffect } from 'react';
import { showToast } from '../../utils/toast';

// Better Auth's codes when a sign-in link does not work. Expired, already used and mistyped links all arrive as
// INVALID_TOKEN, since a used link's token is deleted.
const MESSAGES: Record<string, string> = {
  INVALID_TOKEN: 'That sign-in link has expired or was already used. Enter your email and we’ll send a new one.',
  ATTEMPTS_EXCEEDED: 'That sign-in link was tried too many times. Enter your email and we’ll send a new one.',
};
const FALLBACK = 'We couldn’t sign you in with that link. Enter your email and we’ll send a new one.';

/** A sign-in link that failed sends people here with ?error=CODE: say why once, then tidy the address bar. */
export default function LinkErrorToast() {
  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get('error');
    if (!code) return;
    showToast(MESSAGES[code] ?? FALLBACK, 'error');
    url.searchParams.delete('error');
    url.searchParams.delete('error_description');
    // Replaced, not pushed: Back must not bring the error up again, and a refresh must not repeat the toast.
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }, []);

  return null;
}
