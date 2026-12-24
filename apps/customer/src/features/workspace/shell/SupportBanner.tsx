'use client';

import { endSupportSession, type SupportSession } from '@leadoko/ui/auth/services/meApi';
import Button from '@leadoko/ui/components/ui/Button';
import Notice from '@leadoko/ui/components/ui/Notice';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { errorMessage } from '@leadoko/ui/utils/apiClient';
import { showToast } from '@leadoko/ui/utils/toast';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** Above every page while Leadoko staff look at a customer's dashboard. Back to admin ends the session at once. */
export default function SupportBanner({ session }: { session: SupportSession }) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  const exit = async () => {
    setLeaving(true);
    try {
      await endSupportSession();
      // Opened from admin in its own tab: close it and go back there. Otherwise, go to admin here.
      if (window.opener) window.close();
      else router.push(ROUTES.adminWorkspaces);
    } catch (error) {
      showToast(errorMessage(error, 'Couldn’t end the support session.'), 'error');
      setLeaving(false);
    }
  };

  // The design's amber notice, at the top of the page like "Paused by Leadoko", so the sidebar stays as it is.
  return (
    <Notice
      action={
        <Button variant="ghost" size="sm" loading={leaving} onClick={exit}>
          Back to admin
        </Button>
      }
    >
      You’re viewing <b>{session.workspaceName}</b> as an admin.
    </Notice>
  );
}
