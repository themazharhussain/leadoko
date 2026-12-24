'use client';

import { ROUTES } from '@leadoko/ui/constants/routes';
import { showToast } from '@leadoko/ui/utils/toast';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { adminKeys } from '../data/queryKeys';

// Microsoft sends the super admin back here after a seed sign-in or approval: ?connected= for one inbox,
// ?grant=&active= for a whole-company approval (then pick), or ?error=. Say what happened once, then clean the URL.

const PROBLEMS: Record<string, string> = {
  MICROSOFT_ADMIN_APPROVAL_NEEDED: 'Microsoft needs a Global Administrator to approve Leadoko first.',
  CONNECT_CANCELLED: 'Sign-in was cancelled. Nothing was connected.',
  CONNECT_EXPIRED: 'That sign-in took too long or was already used. Please try again.',
  MAILBOX_HOSTED_BY_GOOGLE: 'Mail for that address is handled by Google, not Microsoft. Use a Google method instead.',
  MAILBOX_HOSTED_ELSEWHERE: 'Mail for that address is handled by another provider. Use the Other provider method.',
  MICROSOFT_ADMIN_NOT_PROVED:
    'That account can’t approve apps for this organisation. Sign in as a Global Administrator.',
  GRANT_WRONG_COMPANY: 'That approval came from a different organisation from the domain you entered.',
  GRANT_NOT_APPROVED: 'Microsoft didn’t confirm the approval. Please try again.',
  MAILBOX_PERMISSIONS_MISSING:
    'Microsoft didn’t give us every permission we need. Please try again and approve them all.',
};
const PROBLEM = 'We couldn’t connect that seed. Please try again.';

type Props = { onResumeGrant: (grantId: string) => void };

/** Reads the Microsoft return params on /admin/seeds. */
export default function SeedConnectResult(props: Props) {
  return (
    <Suspense>
      <ReadResult {...props} />
    </Suspense>
  );
}

function ReadResult({ onResumeGrant }: Props) {
  const params = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const connected = params.get('connected');
  const error = params.get('error');
  const grant = params.get('grant');
  const active = params.get('active');

  useEffect(() => {
    if (!connected && !error && !grant) return;
    if (connected) {
      showToast('Seed connected. It warms up receiving only.', 'success');
      void queryClient.invalidateQueries({ queryKey: adminKeys.seeds() });
      void queryClient.invalidateQueries({ queryKey: adminKeys.seedLoad() });
    } else if (error) {
      showToast(PROBLEMS[error] ?? PROBLEM, 'error');
    } else if (active) {
      showToast('Approved. Now pick the seed inboxes to use.', 'success');
    }
    if (grant && !error) onResumeGrant(grant);
    router.replace(ROUTES.adminSeeds);
  }, [connected, error, grant, active, onResumeGrant, queryClient, router]);

  return null;
}
