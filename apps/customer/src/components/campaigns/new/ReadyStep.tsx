'use client';

import Button from '@leadoko/ui/components/ui/Button';
import FactList from '@leadoko/ui/components/ui/FactList';
import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useDoNotContactCount, useSendingReadiness } from '@/api/queries';
import { FOLLOW_UP_OFFSET_DAYS } from '@/components/campaigns/steps/stepDefaults';
import SettingsSection from '@/components/settings/SettingsSection';
import type { CampaignDraftPlan } from '@/types/types';

type ReadyStepProps = {
  plan: CampaignDraftPlan;
  readyAccounts: number;
  save: { busy: boolean; starting?: boolean; run: (start: boolean) => void };
  onBack: () => void;
};

const STARTS = {
  none: 'When you connect an email account',
  ready: 'Tomorrow morning',
} as const;

/** Step 3 of 3: what happens next, in one list, then save it for later or start sending. */
export default function ReadyStep({ plan, readyAccounts, save, onBack }: ReadyStepProps) {
  const doNotContact = useDoNotContactCount() ?? 0;
  const readiness = useSendingReadiness();
  const who = `${plan.who} at ${plan.business.toLowerCase()} in ${plan.place}`;

  return (
    <>
      <PageTitle step="Step 3 of 3" title="Ready to start?">
        Here’s what happens next.
      </PageTitle>
      <SettingsSection>
        <FactList
          facts={[
            { term: 'Campaign', detail: plan.name },
            { term: 'Who', detail: who },
            ...(plan.estimate === null
              ? []
              : [{ term: 'How many', detail: `About ${formatNumber(plan.estimate)} businesses` }]),
            { term: 'Emails', detail: `1 email and ${FOLLOW_UP_OFFSET_DAYS.length} reminders` },
            {
              term: 'Sent from',
              detail: readyAccounts
                ? `Your ${formatNumber(readyAccounts)} ready ${readyAccounts === 1 ? 'email account' : 'email accounts'}`
                : 'No email account yet',
            },
            { term: 'Never emailed', detail: `${formatNumber(doNotContact)} on your do not contact lists` },
            { term: 'Starts', detail: STARTS[readiness ?? 'ready'] },
            { term: 'You’ll hear', detail: 'When someone is interested' },
          ]}
        />
      </SettingsSection>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" onClick={onBack} disabled={save.busy}>
          Back
        </Button>
        <Button
          variant="ghost"
          onClick={() => save.run(false)}
          loading={save.starting === false}
          disabled={save.starting === true}
        >
          Save for later
        </Button>
        <Button
          onClick={() => save.run(true)}
          loading={save.starting === true}
          disabled={save.starting === false || readiness === 'none'}
        >
          Start sending
        </Button>
      </div>
      {readiness === 'none' ? <p className="text-muted text-sm">Connect an email account to start.</p> : null}
    </>
  );
}
