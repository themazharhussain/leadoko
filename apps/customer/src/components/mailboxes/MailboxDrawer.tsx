'use client';

import ActionBox from '@leadoko/ui/components/ui/ActionBox';
import Button from '@leadoko/ui/components/ui/Button';
import ConfirmPanel from '@leadoko/ui/components/ui/ConfirmPanel';
import Drawer from '@leadoko/ui/components/ui/Drawer';
import FactList from '@leadoko/ui/components/ui/FactList';
import Switch from '@leadoko/ui/components/ui/Switch';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { useState } from 'react';
import { bulkMailboxes, removeMailbox } from '@/api/mailboxesApi';
import { workspaceKeys } from '@/api/queryKeys';
import type { Mailbox } from '@/types/types';
import MailboxHealth from './MailboxHealth';
import MailboxNameBox from './MailboxNameBox';
import { PROVIDER_NAME } from './mailboxWords';
import ReconnectPanel from './ReconnectPanel';
import SignatureSection from './signature/SignatureSection';

const keys = [workspaceKeys.mailboxes()];

/** One email account: how healthy it is, turn it off for a while, sign in again, or remove it. */
export default function MailboxDrawer({ mailbox, onClose }: { mailbox: Mailbox; onClose: () => void }) {
  const [status, setStatus] = useState(mailbox.status);
  const [confirming, setConfirming] = useState(false);
  const [name, setName] = useState(mailbox.displayName);

  const toggle = useAction({
    run: (on: boolean) => bulkMailboxes(on ? 'start' : 'pause', { ids: [mailbox.id] }),
    invalidates: keys,
    success: (_, on) =>
      on ? 'Sending again from this email account.' : 'Paused. Nothing is sent from it until you turn it back on.',
    failure: 'Couldn’t change this email account.',
    onSuccess: (_, on) => setStatus(on ? 'ready' : 'paused'),
  });

  const remove = useAction({
    run: () => removeMailbox(mailbox.id),
    invalidates: keys,
    success: 'Removed. Its sign-in has been deleted.',
    failure: 'Couldn’t remove this email account.',
    onSuccess: onClose,
  });

  return (
    <Drawer title={mailbox.address} subtitle={name} onClose={onClose}>
      {status === 'reconnect' ? <ReconnectPanel mailbox={mailbox} onDone={() => setStatus('ready')} /> : null}

      <MailboxHealth mailbox={{ ...mailbox, status }} />

      <FactList
        facts={[
          {
            term: 'Sent today',
            detail: mailbox.dailyLimit ? `${mailbox.sentToday ?? 0} of ${mailbox.dailyLimit}` : 'None',
          },
          { term: 'Sent last 7 days', detail: String(mailbox.sent7d ?? 0) },
          { term: 'Bounced', detail: String(mailbox.bounces7d ?? 0) },
          { term: 'Replies', detail: String(mailbox.replies7d ?? 0) },
          { term: 'Email provider', detail: PROVIDER_NAME[mailbox.provider] },
        ]}
      />

      <MailboxNameBox mailboxId={mailbox.id} name={name} onSaved={setName} />

      <SignatureSection mailboxId={mailbox.id} hasName={Boolean(name)} />

      {status === 'reconnect' ? null : (
        <Switch
          title="Send from this email account"
          note={status === 'paused' ? 'Off. Nothing is sent from it.' : 'On. Turn it off to stop it for a while.'}
          checked={status !== 'paused'}
          disabled={toggle.isPending}
          onChange={(on) => toggle.mutate(on)}
        />
      )}

      {confirming ? (
        <ConfirmPanel
          title={`Remove ${mailbox.address}?`}
          confirmLabel="Yes, remove it"
          busy={remove.isPending}
          onConfirm={() => remove.mutate()}
          onCancel={() => setConfirming(false)}
        >
          We stop sending from it and delete its sign-in. You can add it again later.
        </ConfirmPanel>
      ) : (
        <ActionBox
          title="Remove this email account"
          action={
            <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
              Remove
            </Button>
          }
        >
          Stops sending and deletes its sign-in.
        </ActionBox>
      )}
    </Drawer>
  );
}
