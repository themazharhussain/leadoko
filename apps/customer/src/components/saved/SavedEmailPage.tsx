'use client';

import BackLink from '@leadoko/ui/components/ui/BackLink';
import Button from '@leadoko/ui/components/ui/Button';
import Loading from '@leadoko/ui/components/ui/Loading';
import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useState } from 'react';
import { useTemplate } from '@/api/queries';
import { workspaceKeys } from '@/api/queryKeys';
import { removeTemplateEmail, renameTemplate, saveTemplateEmail } from '@/api/templatesApi';
import EmailSequence from '@/components/campaigns/emails/EmailSequence';
import { IN_ORDER } from '@/components/campaigns/emails/sequenceWords';
import RenameModal from '@/components/RenameModal';

/** One saved email: its emails and versions, and which campaigns send it. */
export default function SavedEmailPage({ templateId }: { templateId: string }) {
  const { data: template, error } = useTemplate(templateId);
  const [renaming, setRenaming] = useState(false);

  if (error) return <p className="text-muted">{error.message}</p>;
  if (!template) return <Loading />;

  const users = template.usedBy.map((c) => c.name).join(', ');

  return (
    <>
      <BackLink href={ROUTES.savedEmails}>All saved emails</BackLink>
      <PageTitle
        title={template.name}
        action={
          <Button variant="ghost" onClick={() => setRenaming(true)}>
            Rename
          </Button>
        }
      />
      <EmailSequence
        emails={template.emails}
        intro={`${IN_ORDER} ${users ? `Used by ${users}.` : 'No campaigns use this yet.'}`}
        name={template.name}
        who={template.name}
        sampleCampaignId={template.usedBy[0]?.id}
        save={(email) => saveTemplateEmail(template.id, email)}
        remove={(email) => removeTemplateEmail(template.id, email.id)}
        invalidates={[workspaceKeys.templates()]}
      />
      {renaming ? (
        <RenameModal
          title="Rename"
          name={template.name}
          save={(name) => renameTemplate(template.id, name)}
          invalidates={[workspaceKeys.templates()]}
          onClose={() => setRenaming(false)}
        />
      ) : null}
    </>
  );
}
