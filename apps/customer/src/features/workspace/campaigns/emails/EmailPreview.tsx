'use client';

import { useQuery } from '@tanstack/react-query';
import { listLeads } from '../../data/campaignsApi';
import { workspaceKeys } from '../../data/queryKeys';
import type { EmailVersion } from '../../data/types';
import { fillTags } from '../../shared/emailTags';

type EmailPreviewProps = {
  version: Pick<EmailVersion, 'subject' | 'body'>;
  /** A reminder answers in the first email's thread, so it shows under "Re:" that subject. */
  firstSubject: string;
  isReminder: boolean;
  /** Where to borrow a real person from; without one the tags show as words. */
  sampleCampaignId?: string;
};

/** "See how it looks": the email as one real person will see it, white like an inbox, the tags highlighted. */
export default function EmailPreview({ version, firstSubject, isReminder, sampleCampaignId }: EmailPreviewProps) {
  const { data: person = null } = useQuery({
    queryKey: [...workspaceKeys.campaigns(), 'sample', sampleCampaignId],
    queryFn: async () => (await listLeads(sampleCampaignId ?? '', { limit: 1 })).items[0] ?? null,
    enabled: Boolean(sampleCampaignId),
  });
  const name = person ? [person.firstName, person.lastName].filter(Boolean).join(' ') || person.email : '';
  const org = person?.companyName || person?.companyDomain;

  return (
    <>
      <p className="text-muted text-sm">
        {person ? (
          <>
            This is how <b className="text-ink">{name}</b> at {org} will see it.
          </>
        ) : (
          'This is how it will look.'
        )}{' '}
        The highlighted words change for each person.
      </p>
      <div className="grid gap-3 rounded-[10px] border border-line bg-mail px-[18px] py-4 font-mail text-mail-ink text-sm leading-[1.55]">
        <div className="text-lg leading-[1.3]">
          {isReminder ? <>Re: {fillTags(firstSubject, person)}</> : fillTags(version.subject || '(no subject)', person)}
        </div>
        <div className="whitespace-pre-wrap">{fillTags(version.body || '(nothing written yet)', person)}</div>
      </div>
    </>
  );
}
