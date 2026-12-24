'use client';

import { ROUTES } from '@leadoko/ui/constants/routes';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { showToast } from '@leadoko/ui/utils/toast';
import { useRouter } from 'next/navigation';
import { setCampaignSending } from '../data/campaignsApi';
import { workspaceKeys } from '../data/queryKeys';
import type { Campaign } from '../data/types';

/** Start sending (once the first email is written and an account is chosen) or pause one campaign. */
export function useCampaignSending(campaign: Pick<Campaign, 'id' | 'steps' | 'mailboxIds' | 'sendFrom'>) {
  const router = useRouter();

  const toggle = useAction({
    run: (sending: boolean) => setCampaignSending(campaign.id, sending),
    invalidates: [workspaceKeys.campaigns()],
    success: (_, sending) =>
      sending
        ? 'Sending. We’ll tell you when someone wants to talk.'
        : 'Paused. Nothing more is sent until you start it again.',
    failure: 'Couldn’t change the campaign.',
  });

  return {
    busy: toggle.isPending,
    pause: () => toggle.mutate(false),
    start: () => {
      if (!campaign.steps[0]?.body.trim()) {
        router.push(ROUTES.campaignEmails(campaign.id));
        showToast('Write the first email, then press Start sending.');
        return;
      }
      if (campaign.sendFrom === 'chosen' && !campaign.mailboxIds.length) {
        router.push(ROUTES.campaignSettings(campaign.id));
        showToast('Choose which email accounts send it, then press Start sending.');
        return;
      }
      toggle.mutate(true);
    },
  };
}
