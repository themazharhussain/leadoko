'use client';

import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import Notice from '@leadoko/ui/components/ui/Notice';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useSendingReadiness } from '@/api/queries';

/** Shown until the workspace has an email account: nothing can be sent without one. */
export default function ConnectAccountNotice() {
  if (useSendingReadiness() !== 'none') return null;
  return (
    <Notice
      action={
        <ButtonLink href={ROUTES.emailAccounts} variant="ghost" size="sm">
          Connect an email account
        </ButtonLink>
      }
    >
      <b>Connect an email account first.</b>
    </Notice>
  );
}
