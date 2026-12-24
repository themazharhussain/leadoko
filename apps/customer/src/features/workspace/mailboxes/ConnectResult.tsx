'use client';

import { ROUTES } from '@leadoko/ui/constants/routes';
import { showToast } from '@leadoko/ui/utils/toast';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { workspaceKeys } from '../data/queryKeys';
import type { AddMailboxStart } from './connect/AddMailboxModal';

/** The API's error codes from a Microsoft sign-in, in plain words. Unknown codes get the general sentence. */
const PROBLEMS: Record<string, string> = {
  MICROSOFT_ADMIN_APPROVAL_NEEDED: 'Microsoft needs your administrator to approve Leadoko first.',
  CONNECT_CANCELLED: 'Sign-in was cancelled. Nothing was connected.',
  CONNECT_EXPIRED: 'That sign-in took too long or was already used. Please try again.',
  MAILBOX_HOSTED_BY_GOOGLE:
    'Email for that address is handled by Google, not Microsoft. Choose Google to connect it instead.',
  MAILBOX_HOSTED_ELSEWHERE:
    'Email for that address is handled by another provider, not Microsoft. Choose Something else to connect it.',
  MAILBOX_WRONG_ACCOUNT: 'You signed in as a different email account. Sign in as the one that stopped working.',
  GRANT_ADMIN_NOT_PROVED: 'That account is not a super admin of its domain. Sign in with Google as a super admin.',
  MICROSOFT_ADMIN_NOT_PROVED:
    'That account can’t approve apps for this company. Sign in with Microsoft as one of its Global Administrators.',
  GRANT_WORKSPACE_ACCOUNT_NEEDED: 'Sign in with your company’s Google Workspace account, not a personal Gmail account.',
  GRANT_PERSONAL_DOMAIN: 'That is a personal email address, not a company. Connect one inbox instead.',
  GRANT_DOMAIN_TAKEN: 'This domain is already connected to another Leadoko account.',
  GRANT_WRONG_COMPANY:
    'That approval came from a different organisation from the domain you entered. Ask an administrator there.',
  GRANT_NOT_APPROVED: 'Microsoft didn’t confirm the approval. Please try again.',
  MAILBOX_PERMISSIONS_MISSING:
    'Microsoft didn’t give us every permission we need. Please try again and approve them all.',
};
const PROBLEM = 'We couldn’t connect that email account. Please try again.';

type ConnectResultProps = { onResume: (start: AddMailboxStart) => void };

/**
 * Microsoft sends the browser back with ?connected=, ?error= or ?grant=&consented=; Google with
 * ?grant=&provider=google plus &active= or &error=. Say what happened, once.
 */
export default function ConnectResult(props: ConnectResultProps) {
  return (
    <Suspense>
      <ReadResult {...props} />
    </Suspense>
  );
}

function ReadResult({ onResume }: ConnectResultProps) {
  const params = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const connected = params.get('connected');
  const error = params.get('error');
  const grant = params.get('grant');
  const approved = params.get('approved');
  const provider = params.get('provider');
  const active = params.get('active');

  useEffect(() => {
    if (!connected && !error && !grant && !approved) return;
    if (connected) {
      showToast('Mailbox added. It starts getting ready now.', 'success');
      void queryClient.invalidateQueries({ queryKey: workspaceKeys.mailboxes() });
    } else if (error) showToast(PROBLEMS[error] ?? PROBLEM, 'error');
    else if (approved) showToast('Thanks. Your organisation has approved Leadoko.', 'success');
    else if (active) showToast('Connected. Now pick the email accounts to use.', 'success');
    if (grant) onResume({ view: provider === 'google' ? 'grant_google' : 'grant_microsoft', grantId: grant });
    else if (provider === 'google') onResume({ view: 'grant_google' });
    router.replace(ROUTES.emailAccounts);
  }, [connected, error, grant, approved, provider, active, onResume, queryClient, router]);

  return null;
}
