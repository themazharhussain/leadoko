'use client';

import Loading from '@leadoko/ui/components/ui/Loading';
import { ROUTES } from '@leadoko/ui/constants/routes';
import Link from 'next/link';
import { updateCampaign } from '@/api/campaignsApi';
import { useCampaign, useCampaignBrief, useTemplate } from '@/api/queries';
import { workspaceKeys } from '@/api/queryKeys';
import EmailSequence, { blankVersion } from '@/components/campaigns/emails/EmailSequence';
import { IN_ORDER } from '@/components/campaigns/emails/sequenceWords';
import { MAX_STEPS } from '@/components/campaigns/steps/stepDefaults';
import type { Campaign, CampaignStep, TemplateEmail } from '@/types/types';

/**
 * A campaign's emails as a sequence: version A is the step itself, B and C its `versions`, each with how it is
 * doing; a reminder's wait is counted from the email before it.
 */
function toEmails(steps: CampaignStep[]): TemplateEmail[] {
  return steps.map((step, index) => ({
    id: String(index),
    waitDays: index === 0 ? 0 : step.offsetDays - (steps[index - 1]?.offsetDays ?? 0),
    versions: [{ subject: step.subject, body: step.body }, ...(step.versions ?? [])].map((wording, version) => ({
      ...blankVersion(),
      ...wording,
      ...step.results?.[version],
    })),
  }));
}

/** Back to steps: each reminder `offsetDays` after the first email; A is the step, B and C go in `versions`. */
function toSteps(emails: TemplateEmail[]): CampaignStep[] {
  let offsetDays = 0;
  return emails.map((email, index) => {
    if (index > 0) offsetDays += email.waitDays;
    // Reminders answer in the thread, so only the first email keeps its subjects.
    const [first = blankVersion(), ...others] = email.versions
      .filter((version) => version.body.trim())
      .map((version) => ({ subject: index === 0 ? version.subject : '', body: version.body }));
    return { ...first, offsetDays, ...(others.length ? { versions: others } : {}) };
  });
}

/** The campaign's emails: the first one and its reminders, in order. */
export default function CampaignEmailsPage({ campaignId }: { campaignId: string }) {
  const { data: campaign } = useCampaign(campaignId);
  if (!campaign) return <Loading />;
  return <Emails key={campaign.updatedAt} campaign={campaign} />;
}

function Emails({ campaign }: { campaign: Campaign }) {
  const brief = useCampaignBrief(campaign.id).data;
  const template = useTemplate(campaign.templateId).data;
  const emails = toEmails(campaign.steps);

  const replace = (next: TemplateEmail[]) => updateCampaign(campaign.id, { steps: toSteps(next) }).then(() => {});

  return (
    <EmailSequence
      emails={emails}
      intro={
        <>
          {IN_ORDER}
          {template ? (
            <>
              {' '}
              These started from your saved email{' '}
              <Link href={ROUTES.savedEmail(template.id)} className="underline underline-offset-4">
                {template.name}
              </Link>
              .
            </>
          ) : null}
        </>
      }
      name={campaign.name}
      who={brief?.text || campaign.name}
      sampleCampaignId={campaign.id}
      maxEmails={MAX_STEPS}
      save={(email, index) =>
        replace(index < emails.length ? emails.map((entry, at) => (at === index ? email : entry)) : [...emails, email])
      }
      remove={(_, index) => replace(emails.filter((_, at) => at !== index))}
      invalidates={[workspaceKeys.campaigns()]}
    />
  );
}
