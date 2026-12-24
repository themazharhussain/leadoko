'use client';

import Button from '@leadoko/ui/components/ui/Button';
import type { ButtonSize } from '@leadoko/ui/components/ui/buttonStyles';
import type { Campaign } from '../data/types';
import { useSendingReadiness } from '../shared/queries';
import { useCampaignSending } from './useCampaignSending';

type SendingButtonProps = { campaign: Campaign; size?: ButtonSize; quiet?: boolean };

/** Pause while flying; Start sending (or Start again) otherwise. */
export default function SendingButton({ campaign, size, quiet = false }: SendingButtonProps) {
  const sending = useCampaignSending(campaign);
  const noAccount = useSendingReadiness() === 'none';

  if (campaign.status === 'active') {
    return (
      <Button variant="ghost" size={size} loading={sending.busy} onClick={sending.pause}>
        Pause
      </Button>
    );
  }
  return (
    <Button
      variant={quiet ? 'ghost' : 'solid'}
      size={size}
      loading={sending.busy}
      disabled={noAccount}
      title={noAccount ? 'Connect an email account to start' : undefined}
      onClick={sending.start}
    >
      {campaign.status === 'draft' ? 'Start sending' : 'Start again'}
    </Button>
  );
}
