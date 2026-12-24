'use client';

import { MicrosoftLogo } from '@leadoko/ui/components/icons';
import Button from '@leadoko/ui/components/ui/Button';
import CopyRow from '@leadoko/ui/components/ui/CopyRow';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getAdminApprovalLink, startMicrosoft } from '../../data/mailboxesApi';
import { workspaceKeys } from '../../data/queryKeys';
import { followRedirect } from '../../shared/followRedirect';
import TickList from './TickList';

const PERMISSIONS = [
  'We send your campaign emails and read the replies',
  'We never see your password',
  'You can disconnect any time',
];

/** "Continue with Microsoft" for one mailbox, and what to do if Microsoft asks for an administrator. */
export default function OutlookSignIn() {
  const [askedAdmin, setAskedAdmin] = useState(false);
  const approval = useQuery({
    queryKey: workspaceKeys.approvalLink(),
    queryFn: getAdminApprovalLink,
    enabled: askedAdmin,
  });

  const signIn = useAction({
    run: () => startMicrosoft(),
    invalidates: [],
    failure: 'Couldn’t open Microsoft sign-in.',
    onSuccess: followRedirect,
  });

  return (
    <div className="grid gap-[18px]">
      <div className="flex items-center gap-3.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-[10px] border border-line">
          <MicrosoftLogo />
        </span>
        <div>
          <b className="block text-[17px]">Sign in with your Microsoft account</b>
          <span className="text-[15px] text-muted">
            A Microsoft window opens. Press <b className="text-ink">Accept</b> and you’re done.
          </span>
        </div>
      </div>
      <TickList items={PERMISSIONS} />
      <Button loading={signIn.isPending} onClick={() => signIn.mutate()} className="w-full">
        Sign in with Microsoft
      </Button>
      {approval.data?.url ? (
        <div className="grid gap-2.5 rounded-xl bg-welcome p-4">
          <b>Microsoft says you need an admin’s approval?</b>
          <p className="text-[15px] text-muted">
            Your company only lets its IT admin approve new apps. Send them this link. Once they approve, everyone in
            your company can sign in here.
          </p>
          <CopyRow label="Link for your IT admin" value={approval.data.url} />
        </div>
      ) : (
        <TextButton onClick={() => setAskedAdmin(true)}>Microsoft says you need an admin’s approval?</TextButton>
      )}
    </div>
  );
}
