import { formatNumber, formatPercent } from '@leadoko/ui/utils/format';
import { useSendingReadiness } from '@/api/queries';
import type { Campaign } from '@/types/types';

/** One line of numbers once the first email has gone; before that, what happens next. */
export default function CampaignProgress({ campaign }: { campaign: Campaign }) {
  const { stats } = campaign;
  const noAccount = useSendingReadiness() === 'none';
  if (!stats.emailed) {
    if (campaign.status !== 'active' && noAccount) return 'Not started yet. Connect an email account to start.';
    return campaign.status === 'active'
      ? 'Sending starts tomorrow morning. We’re finding the right people now.'
      : 'Not started yet. Check the emails, then press Start sending.';
  }
  return (
    <>
      <b className="text-ink">{formatNumber(stats.emailed)}</b> emailed ·{' '}
      {campaign.openTracking ? (
        <>
          <b className="text-ink">{formatPercent(stats.opened, stats.emailed)}</b> opened ·{' '}
        </>
      ) : null}
      <b className="text-ink">{formatPercent(stats.replied, stats.emailed)}</b> replied ·{' '}
      <b className="text-brand-strong">{formatNumber(stats.interested)}</b> interested
    </>
  );
}
