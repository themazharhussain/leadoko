'use client';

import ActionBox from '@leadoko/ui/components/ui/ActionBox';
import Button from '@leadoko/ui/components/ui/Button';
import ConfirmPanel from '@leadoko/ui/components/ui/ConfirmPanel';
import Switch from '@leadoko/ui/components/ui/Switch';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { useState } from 'react';
import { disconnectSeed, removeMailbox, setMailboxPaused, setSeedPaused } from '../data/adminApi';
import { adminKeys } from '../data/queryKeys';

// Pause/start and remove one inbox from the admin CRM. Seeds are Leadoko's own and go through the seed routes;
// customers' inboxes go through the customer path (scoped to their workspace, audited there). Both the list drawer and
// the single-inbox page use this, so it takes only the few fields they share.
type ControlTarget = { id: string; kind: string; status: string; address: string };

/** The admin's own controls for one inbox: a pause switch and a remove action, routed by whether it is a seed. */
export default function AdminMailboxControls({
  mailbox,
  onRemoved,
}: {
  mailbox: ControlTarget;
  onRemoved: () => void;
}) {
  const seed = mailbox.kind === 'seed';
  const [paused, setPaused] = useState(mailbox.status === 'paused');
  const [confirming, setConfirming] = useState(false);

  const invalidates = [adminKeys.mailboxes(), adminKeys.seeds(), adminKeys.seedLoad()];

  const toggle = useAction<boolean, { ok: true }>({
    run: (on) => (seed ? setSeedPaused(mailbox.id, !on) : setMailboxPaused(mailbox.id, !on)),
    invalidates,
    success: (_r, on) => (on ? 'Back on.' : 'Paused. It sends nothing until started.'),
    failure: 'We couldn’t change that inbox.',
    // Keep the switch in step with what was just done, so it doesn't look stale until the list refetches.
    onSuccess: (_r, on) => setPaused(!on),
  });

  const remove = useAction({
    run: () => (seed ? disconnectSeed(mailbox.id) : removeMailbox(mailbox.id)),
    invalidates,
    success: 'Disconnected. Its sign-in is deleted.',
    failure: 'We couldn’t disconnect it.',
    onSuccess: onRemoved,
  });

  // A seed waiting to be signed in again (reconnect) has nothing to pause; neither does a customer inbox in that state.
  const canPause = mailbox.status !== 'reconnect';

  const what = seed ? 'seed' : 'email account';

  return (
    <div className="grid gap-3">
      {canPause ? (
        <Switch
          title={seed ? 'Use this seed for warm-up' : 'Send from this email account'}
          note={paused ? 'Off. Nothing is sent from it.' : 'On. Turn it off to stop it for a while.'}
          checked={!paused}
          disabled={toggle.isPending}
          onChange={(on) => toggle.mutate(on)}
        />
      ) : null}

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
          title={`Remove this ${what}`}
          action={
            <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
              Remove
            </Button>
          }
        >
          Stops sending and deletes its sign-in.
        </ActionBox>
      )}
    </div>
  );
}
