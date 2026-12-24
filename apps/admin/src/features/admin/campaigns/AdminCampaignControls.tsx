'use client';

import ActionBox from '@leadoko/ui/components/ui/ActionBox';
import Button from '@leadoko/ui/components/ui/Button';
import ConfirmPanel from '@leadoko/ui/components/ui/ConfirmPanel';
import Switch from '@leadoko/ui/components/ui/Switch';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { useState } from 'react';
import { deleteCampaign, setCampaignStatus } from '../data/opsApi';
import { adminKeys } from '../data/queryKeys';
import type { AdminCampaignStatus } from '../data/types';

// Both controls run through the customer's own campaign path on the API, scoped to the campaign's workspace and
// audited there, so they behave exactly as the customer doing it. It takes only the fields the drawer shares.
type ControlTarget = { id: string; name: string; status: AdminCampaignStatus };

/** The admin's own controls for one campaign: a sending switch (pause/resume) and a delete action. */
export default function AdminCampaignControls({
  campaign,
  onDeleted,
}: {
  campaign: ControlTarget;
  onDeleted: () => void;
}) {
  const [sending, setSending] = useState(campaign.status === 'active');
  const [confirming, setConfirming] = useState(false);

  const invalidates = [adminKeys.campaigns()];

  const toggle = useAction<boolean, { ok: true }>({
    run: (on) => setCampaignStatus(campaign.id, on ? 'active' : 'paused'),
    invalidates,
    success: (_r, on) => (on ? 'Sending. Replies land in the customer’s Inbox.' : 'Paused. Nothing more is sent.'),
    failure: 'We couldn’t change that campaign.',
    // Keep the switch in step with what was just done, so it doesn't look stale until the list refetches.
    onSuccess: (_r, on) => setSending(on),
  });

  const remove = useAction({
    run: () => deleteCampaign(campaign.id),
    invalidates,
    success: 'Deleted. Sending stopped at once.',
    failure: 'We couldn’t delete it.',
    onSuccess: onDeleted,
  });

  return (
    <div className="grid gap-3">
      <Switch
        title="Send this campaign"
        note={sending ? 'On. Pause it to stop sending for a while.' : 'Off. Nothing is sent until it starts.'}
        checked={sending}
        disabled={toggle.isPending}
        onChange={(on) => toggle.mutate(on)}
      />

      {confirming ? (
        <ConfirmPanel
          title={`Delete ${campaign.name}?`}
          confirmLabel="Yes, delete it"
          busy={remove.isPending}
          onConfirm={() => remove.mutate()}
          onCancel={() => setConfirming(false)}
        >
          Sending stops at once. Replies the customer has already had stay in their Inbox.
        </ConfirmPanel>
      ) : (
        <ActionBox
          title="Delete this campaign"
          action={
            <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
              Delete
            </Button>
          }
        >
          Stops sending at once. Replies already received stay.
        </ActionBox>
      )}
    </div>
  );
}
