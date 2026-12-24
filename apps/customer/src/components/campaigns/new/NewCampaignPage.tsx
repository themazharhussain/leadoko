'use client';

import BackLink from '@leadoko/ui/components/ui/BackLink';
import { ROUTES } from '@leadoko/ui/constants/routes';
import ConnectAccountNotice from '@/components/ConnectAccountNotice';
import MissingKeysNotice from '@/components/MissingKeysNotice';
import AboutStep from './AboutStep';
import PlanStep from './PlanStep';
import ReadyStep from './ReadyStep';
import { useNewCampaign } from './useNewCampaign';

/** New campaign: say what it is about, check what Leadoko made of it, then start sending. */
export default function NewCampaignPage() {
  const flow = useNewCampaign();

  return (
    <>
      <BackLink href={ROUTES.campaigns}>Your campaigns</BackLink>
      <ConnectAccountNotice />
      <MissingKeysNotice
        needs={['anthropic', 'hunter', 'millionverifier']}
        reason="Writing the campaign needs Anthropic. Finding people needs Hunter, and checking their addresses needs MillionVerifier. Add them in Settings, API keys."
      />
      {flow.step === 1 || !flow.plan ? (
        <AboutStep
          said={flow.said}
          onSaid={flow.setSaid}
          thinking={flow.thinking}
          error={flow.error}
          asked={flow.asked}
          onNext={flow.next}
        />
      ) : flow.step === 2 ? (
        <PlanStep
          plan={flow.plan}
          onChange={flow.changePlan}
          refine={flow.refine}
          onBack={flow.back}
          onNext={flow.next}
        />
      ) : (
        <ReadyStep plan={flow.plan} readyAccounts={flow.readyAccounts} save={flow.save} onBack={flow.back} />
      )}
    </>
  );
}
