'use client';

import Button from '@leadoko/ui/components/ui/Button';
import ConfirmPanel from '@leadoko/ui/components/ui/ConfirmPanel';
import Switch from '@leadoko/ui/components/ui/Switch';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { changeBrief, createBrief, deleteBrief } from '@/api/briefsApi';
import { deleteCampaign, updateCampaign } from '@/api/campaignsApi';
import { useCampaign, useCampaignBrief } from '@/api/queries';
import { workspaceKeys } from '@/api/queryKeys';
import WhoField, { WHO_MIN } from '@/components/campaigns/WhoField';
import MissingKeysNotice from '@/components/MissingKeysNotice';
import SettingsSection from '@/components/settings/SettingsSection';
import type { Brief } from '@/types/briefTypes';
import type { Campaign, CampaignSendFrom, CampaignStep } from '@/types/types';
import SendFromField from './SendFromField';
import SendWindowFields, { FULL_WINDOW, isFullWindow } from './SendWindowFields';
import TemplatePicker from './TemplatePicker';

export default function CampaignSettingsPage({ campaignId }: { campaignId: string }) {
  const { data: campaign } = useCampaign(campaignId);
  const brief = useCampaignBrief(campaignId);
  if (!campaign || brief.data === undefined) return null;
  return <SettingsForm key={`${campaign.updatedAt}:${brief.data?.id ?? ''}`} campaign={campaign} brief={brief.data} />;
}

/** Who to reach, the emails, when and from where it sends, then deleting the campaign. */
function SettingsForm({ campaign, brief }: { campaign: Campaign; brief: Brief | null }) {
  const router = useRouter();
  const [who, setWho] = useState(brief?.text ?? '');
  const [templateId, setTemplateId] = useState<string | null>(campaign.templateId ?? null);
  const [steps, setSteps] = useState<CampaignStep[] | null>(null);
  const [window, setWindow] = useState(campaign.sendWindow ?? FULL_WINDOW);
  const [senders, setSenders] = useState<{ sendFrom: CampaignSendFrom; mailboxIds: string[] }>({
    sendFrom: campaign.sendFrom,
    mailboxIds: campaign.mailboxIds,
  });
  const [openTracking, setOpenTracking] = useState(campaign.openTracking);
  const [confirming, setConfirming] = useState(false);
  const [whoError, setWhoError] = useState<string | undefined>();

  const save = useAction({
    run: async () => {
      await updateCampaign(campaign.id, {
        ...senders,
        templateId,
        ...(steps ? { steps } : {}),
        sendWindow: isFullWindow(window) ? null : window,
        openTracking,
      });
      await saveWho(campaign.id, brief, who.trim());
    },
    invalidates: [workspaceKeys.campaigns(), workspaceKeys.briefs(), workspaceKeys.templates()],
    success: 'Campaign settings saved.',
    failure: 'Couldn’t save the campaign.',
  });

  const remove = useAction({
    run: () => deleteCampaign(campaign.id),
    invalidates: [workspaceKeys.campaigns()],
    success: 'Campaign deleted.',
    failure: 'Couldn’t delete the campaign.',
    onSuccess: () => router.push(ROUTES.campaigns),
  });

  const submit = () => {
    if (who.trim() && who.trim().length < WHO_MIN) return setWhoError('Say a little more about who you want to reach.');
    if (!window.days.length) return;
    setWhoError(undefined);
    save.mutate();
  };

  return (
    <>
      <MissingKeysNotice
        needs={['hunter', 'millionverifier', 'anthropic']}
        reason="Finding people needs Hunter, checking their addresses needs MillionVerifier, and planning the search needs Anthropic. Add them in Settings, API keys."
      />
      <SettingsSection>
        <WhoField
          value={who}
          onChange={setWho}
          label="Who you want to reach"
          hint="Changing this only affects people we haven’t found yet."
          error={whoError}
        />
        <TemplatePicker
          value={templateId}
          onChange={(chosen, copied) => {
            setTemplateId(chosen);
            setSteps(copied);
          }}
        />
        <SendWindowFields value={window} onChange={setWindow} />
        <SendFromField
          sendFrom={senders.sendFrom}
          mailboxIds={senders.mailboxIds}
          onChange={(sendFrom, mailboxIds) => setSenders({ sendFrom, mailboxIds })}
        />
        <Switch
          checked={openTracking}
          onChange={setOpenTracking}
          title="Count opens"
          note="Adds a tiny image to each email so we can see who opens it. Off sends fewer emails to spam."
        />
        <div>
          <Button loading={save.isPending} onClick={submit}>
            Save
          </Button>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Delete this campaign"
        note="Stops sending straight away. Replies you’ve already had stay in your Inbox."
      >
        {confirming ? (
          <ConfirmPanel
            title={`Delete ${campaign.name}?`}
            confirmLabel="Yes, delete it"
            busy={remove.isPending}
            onConfirm={() => remove.mutate()}
            onCancel={() => setConfirming(false)}
          >
            It stops sending straight away. Replies you’ve already had stay in your Inbox.
          </ConfirmPanel>
        ) : (
          <div>
            <Button variant="ghost" onClick={() => setConfirming(true)}>
              Delete campaign
            </Button>
          </div>
        )}
      </SettingsSection>
    </>
  );
}

/** Only a changed brief is re-planned (a paid call); an emptied one stops the finding. */
async function saveWho(campaignId: string, brief: Brief | null, text: string): Promise<void> {
  if (!brief) {
    if (text) await createBrief({ text, campaignId });
    return;
  }
  if (!text) return deleteBrief(brief.id);
  if (text !== brief.text) await changeBrief(brief.id, { text });
}
