import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import Panel from '@leadoko/ui/components/ui/Panel';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { formatNumber, formatPercent } from '@leadoko/ui/utils/format';
import Link from 'next/link';
import { useSendingReadiness } from '@/api/queries';
import type { Campaign } from '@/types/types';
import { CAMPAIGN_STATE } from './campaignWords';
import SendingButton from './SendingButton';

/** One line of numbers once the first email has gone; before that, what happens next. */
function Progress({ campaign }: { campaign: Campaign }) {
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

/** One campaign in the list: how it's going, and the three things people do next. */
export default function CampaignCard({ campaign }: { campaign: Campaign }) {
  const state = CAMPAIGN_STATE[campaign.status];
  return (
    <Panel className="grid gap-2.5 px-5 py-[18px] max-[760px]:py-[22px]">
      <div>
        <StatusTag tone={state.tone}>{state.label}</StatusTag>
      </div>
      <Link
        href={ROUTES.campaign(campaign.id)}
        className="font-bold font-heading text-[19px] text-ink leading-[1.3] tracking-[-0.015em] no-underline"
      >
        {campaign.name}
      </Link>
      <p className="text-[15px] text-muted">
        <Progress campaign={campaign} />
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <SendingButton campaign={campaign} size="sm" quiet />
        <ButtonLink href={ROUTES.campaignEmails(campaign.id)} variant="ghost" size="sm">
          Change the email
        </ButtonLink>
        <ButtonLink href={ROUTES.campaign(campaign.id)} variant="ghost" size="sm">
          See who we’ve emailed
        </ButtonLink>
      </div>
    </Panel>
  );
}
