'use client';

import { ChevronRightIcon } from '@leadoko/ui/components/icons';
import Button from '@leadoko/ui/components/ui/Button';
import CopyRow from '@leadoko/ui/components/ui/CopyRow';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { showToast } from '@leadoko/ui/utils/toast';
import { checkGrant, googleSignIn, microsoftConsent } from '../../data/grantsApi';
import type { Grant } from '../../data/types';
import { followRedirect } from '../../shared/followRedirect';
import { useConnectMethods } from '../../shared/queries';
import ModalActions from './ModalActions';
import OutLink from './OutLink';

const GOOGLE_ADMIN_DELEGATION = 'https://admin.google.com/ac/owl/domainwidedelegation';
const GOOGLE_PATH = [
  'admin.google.com',
  'Security',
  'Access and data control',
  'API controls',
  'Manage domain-wide delegation',
];

type GrantAuthoriseProps = {
  grant: Grant;
  onActive: () => void;
  /** A check that failed may have changed the connection (e.g. the account was not a super admin): reload it. */
  onFailed?: () => void;
};

/** The company's administrator approves Leadoko. Then we check the record and the approval together. */
export default function GrantAuthorise({ grant, onActive, onFailed }: GrantAuthoriseProps) {
  const { data: methods } = useConnectMethods();

  const check = useAction({
    run: () => checkGrant(grant.id),
    invalidates: [],
    failure: 'Couldn’t check the connection.',
    onSuccess: (result) => {
      if (result.status === 'active') onActive();
      else
        showToast(result.lastError ?? 'Not yet. The record or the approval isn’t showing. Try again in a few minutes.');
    },
    onError: () => onFailed?.(),
  });

  const consent = useAction({
    run: () => microsoftConsent(grant.id),
    invalidates: [],
    failure: 'Couldn’t open Microsoft’s approval screen.',
    onSuccess: followRedirect,
  });

  const switchAdmin = useAction({
    run: () => googleSignIn(grant.id),
    invalidates: [],
    failure: 'Couldn’t open Google sign-in.',
    onSuccess: followRedirect,
  });

  const checkButton = (
    <Button loading={check.isPending} onClick={() => check.mutate()}>
      {grant.provider === 'google' ? 'I’ve authorised it' : 'Check the approval'}
    </Button>
  );

  if (grant.provider === 'microsoft') {
    return (
      <div className="grid gap-4">
        <p className="text-[15px] text-muted">
          A Global Administrator approves once for the whole organisation. Nobody else has to approve anything, and
          there are no passwords.
        </p>
        <ModalActions note="They approve in Microsoft’s own window.">
          <Button variant="ghost" loading={consent.isPending} onClick={() => consent.mutate()}>
            Open Microsoft’s approval screen
          </Button>
          {checkButton}
        </ModalActions>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <p className="text-[15px] text-muted">
        {grant.adminSignedIn ? (
          <>
            Signed in as <b className="text-ink">{grant.adminEmail}</b>. Last step: authorise Leadoko in Google Admin
            for <b className="text-ink">{grant.domain}</b>. A super admin does this once, and no app passwords are
            needed.
          </>
        ) : (
          'A super admin of the domain does this once. It lets Leadoko act for the email accounts you pick, with no app passwords.'
        )}
      </p>
      <p className="flex flex-wrap items-center gap-1.5 text-muted text-sm">
        {GOOGLE_PATH.map((part, index) => (
          <span key={part} className="contents">
            {index ? <ChevronRightIcon className="size-3.5" /> : null}
            <span className="rounded-lg border border-line bg-canvas px-2.5 py-1 font-bold text-ink">{part}</span>
          </span>
        ))}
      </p>
      <p className="text-muted text-sm">
        Press Add new. Paste the Client ID, then the scopes exactly as they are, then press Authorise.
      </p>
      {methods?.googleWorkspace.clientId ? (
        <CopyRow label="Client ID" value={methods.googleWorkspace.clientId} />
      ) : null}
      {methods?.googleWorkspace.scopes ? (
        <CopyRow
          label="OAuth scopes (comma separated)"
          value={methods.googleWorkspace.scopes}
          shown="gmail.modify, gmail.settings.basic, admin.directory.user.readonly"
        />
      ) : null}
      <ModalActions>
        {grant.adminSignedIn ? (
          <Button variant="ghost" loading={switchAdmin.isPending} onClick={() => switchAdmin.mutate()}>
            Sign in as someone else
          </Button>
        ) : null}
        <OutLink href={GOOGLE_ADMIN_DELEGATION}>Open Google Admin</OutLink>
        {checkButton}
      </ModalActions>
    </div>
  );
}
