'use client';

import Loading from '@leadoko/ui/components/ui/Loading';
import { LoadError } from '@leadoko/ui/components/ui/QueryState';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getGrant } from '../../data/grantsApi';
import { workspaceKeys } from '../../data/queryKeys';
import type { Grant, GrantProvider } from '../../data/types';
import { useConnectMethods } from '../../shared/queries';
import GoogleGrantFlow from './GoogleGrantFlow';
import GrantAuthorise from './GrantAuthorise';
import GrantPick from './GrantPick';
import GrantProof from './GrantProof';
import MicrosoftGrantFlow from './MicrosoftGrantFlow';
import StepPills from './StepPills';

type GrantWizardProps = {
  provider: GrantProvider;
  /** Resume a connection, e.g. coming back from Google or Microsoft. */
  grantId?: string;
  onDone: () => void;
};

/**
 * Whole-company connect. Google (admin sign-in) and Microsoft (admin consent) need no DNS record and have their
 * own flows; the DNS record route stays for an administrator who is not the person connecting.
 */
export default function GrantWizard({ provider, grantId, onDone }: GrantWizardProps) {
  const { data: methods } = useConnectMethods();
  const [useDns, setUseDns] = useState(false);
  if (provider === 'google' && methods?.googleWorkspace.adminSignIn && !useDns) {
    return <GoogleGrantFlow grantId={grantId} onUseDns={() => setUseDns(true)} onDone={onDone} />;
  }
  if (provider === 'microsoft' && methods?.microsoftOrg && !useDns) {
    return <MicrosoftGrantFlow grantId={grantId} onUseDns={() => setUseDns(true)} onDone={onDone} />;
  }
  return <DnsGrantFlow provider={provider} grantId={grantId} onDone={onDone} />;
}

function DnsGrantFlow({ provider, grantId, onDone }: GrantWizardProps) {
  const [step, setStep] = useState(grantId ? 2 : 1);
  const [grant, setGrant] = useState<Grant | null>(null);
  const resumed = useQuery({
    queryKey: workspaceKeys.grant(grantId ?? ''),
    queryFn: () => getGrant(grantId ?? ''),
    enabled: Boolean(grantId) && !grant,
  });
  const current = grant ?? resumed.data ?? null;
  const labels = [
    'Prove you own the domain',
    provider === 'google' ? 'Authorise in Google Admin' : 'Administrator approves',
    'Pick email accounts',
  ];

  return (
    <div className="grid gap-4">
      <StepPills labels={labels} at={step} />
      {step === 1 ? (
        <GrantProof provider={provider} grant={current} onCreated={setGrant} onNext={() => setStep(2)} />
      ) : null}
      {step > 1 && !current && resumed.error ? (
        <LoadError title="We couldn’t load this company connection" error={resumed.error} />
      ) : null}
      {step > 1 && !current && !resumed.error ? <Loading /> : null}
      {step === 2 && current ? <GrantAuthorise grant={current} onActive={() => setStep(3)} /> : null}
      {step === 3 && current ? <GrantPick grant={current} onDone={onDone} /> : null}
    </div>
  );
}
