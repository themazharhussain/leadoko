'use client';

import Loading from '@leadoko/ui/components/ui/Loading';
import { LoadError } from '@leadoko/ui/components/ui/QueryState';
import { useQuery } from '@tanstack/react-query';
import { getGrant } from '../../data/grantsApi';
import { workspaceKeys } from '../../data/queryKeys';
import GrantAdminSignIn from './GrantAdminSignIn';
import GrantAuthorise from './GrantAuthorise';
import GrantPick from './GrantPick';
import StepPills from './StepPills';

const LABELS = ['Sign in as a super admin', 'Authorise in Google Admin', 'Pick email accounts'];

type GoogleGrantFlowProps = { grantId?: string; onUseDns: () => void; onDone: () => void };

/**
 * Google whole company with admin sign-in. Which screen shows follows the connection itself, so it is never out of
 * date: none yet or not signed in → sign in; signed in but Leadoko not authorised → authorise; active → pick.
 */
export default function GoogleGrantFlow({ grantId, onUseDns, onDone }: GoogleGrantFlowProps) {
  const grant = useQuery({
    queryKey: workspaceKeys.grant(grantId ?? ''),
    queryFn: () => getGrant(grantId ?? ''),
    enabled: Boolean(grantId),
  });
  const current = grant.data ?? null;
  const reload = () => void grant.refetch();
  const step = !current ? 1 : current.status === 'active' ? 3 : current.adminSignedIn ? 2 : 1;

  if (grant.error) return <LoadError title="We couldn’t load this company connection" error={grant.error} />;
  if (grantId && grant.isPending) return <Loading />;

  return (
    <div className="grid gap-4">
      <StepPills labels={LABELS} at={step} />
      {step === 1 ? <GrantAdminSignIn grant={current} onUseDns={onUseDns} /> : null}
      {step === 2 && current ? <GrantAuthorise grant={current} onActive={reload} onFailed={reload} /> : null}
      {step === 3 && current ? <GrantPick grant={current} onDone={onDone} /> : null}
    </div>
  );
}
