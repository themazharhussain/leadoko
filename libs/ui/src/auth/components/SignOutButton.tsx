'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FOOTER_LINK_CLASSES } from '../../components/ui/FooterLink';
import Spinner from '../../components/ui/Spinner';
import { ROUTES } from '../../constants/routes';
import { errorMessage, setActiveWorkspace } from '../../utils/apiClient';
import { cn } from '../../utils/cn';
import { showToast } from '../../utils/toast';
import { clearSessionHint } from '../hooks/useSessionHint';
import { signOut } from '../services/authApi';

/**
 * Signs out and opens the sign-in page. Everything the dashboard remembered about this person (who they are, their
 * workspace, cached lists) is dropped first, and the page is loaded fresh, so nothing from the last account shows.
 */
export default function SignOutButton() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  const handleClick = async () => {
    setBusy(true);
    try {
      await signOut();
    } catch (error) {
      setBusy(false);
      showToast(errorMessage(error, 'Couldn’t sign you out.'), 'error');
      return;
    }
    setActiveWorkspace(null);
    clearSessionHint();
    queryClient.clear();
    window.location.replace(ROUTES.signIn);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy}
      aria-busy={busy || undefined}
      className={cn(FOOTER_LINK_CLASSES, 'relative')}
    >
      {/* The words stay in place while busy, so the button never changes size; the spinner sits over them. */}
      <span className={busy ? 'invisible' : undefined}>Sign out</span>
      {busy ? (
        <span className="absolute inset-0 grid place-items-center">
          <Spinner label="Signing out" />
        </span>
      ) : null}
    </button>
  );
}
