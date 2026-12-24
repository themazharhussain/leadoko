'use client';

import { GoogleLogo } from '@leadoko/ui/components/icons';
import Button from '@leadoko/ui/components/ui/Button';
import Notice from '@leadoko/ui/components/ui/Notice';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { googleSignIn } from '../../data/grantsApi';
import type { Grant } from '../../data/types';
import { followRedirect } from '../../shared/followRedirect';
import ModalActions from './ModalActions';

type GrantAdminSignInProps = {
  /** Set when signing in again for a connection that already exists (its last problem is shown). */
  grant?: Grant | null;
  onUseDns: () => void;
};

/** Google: a super admin signs in with Google. Their account gives us the domain, so nothing is typed. */
export default function GrantAdminSignIn({ grant, onUseDns }: GrantAdminSignInProps) {
  const signIn = useAction({
    run: () => googleSignIn(grant?.id),
    invalidates: [],
    failure: 'Couldn’t open Google sign-in.',
    onSuccess: followRedirect,
  });

  return (
    <div className="grid gap-4">
      {grant?.lastError ? <Notice>{grant.lastError}</Notice> : null}
      <p className="text-[15px] text-muted">
        A super admin of your Google Workspace signs in with Google. We connect their company’s domain and only see
        their email address, nothing in their mailbox. They sign in on Google’s own page.
      </p>
      <ModalActions note={<TextButton onClick={onUseDns}>Use a DNS record instead</TextButton>}>
        <Button loading={signIn.isPending} onClick={() => signIn.mutate()}>
          <GoogleLogo className="size-4" /> Sign in with Google
        </Button>
      </ModalActions>
    </div>
  );
}
