'use client';

import { ROUTES } from '@leadoko/ui/constants/routes';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { errorMessage } from '@leadoko/ui/utils/apiClient';
import { showToast } from '@leadoko/ui/utils/toast';
import { useRouter } from 'next/navigation';
import { useLayoutEffect, useRef, useState } from 'react';
import { createBrief } from '@/api/briefsApi';
import { createCampaign, draftCampaign, setCampaignSending, updateCampaign } from '@/api/campaignsApi';
import { useReadyMailboxes } from '@/api/queries';
import { workspaceKeys } from '@/api/queryKeys';
import { defaultSteps } from '@/components/campaigns/steps/stepDefaults';
import { WHO_MIN } from '@/components/campaigns/WhoField';
import type {
  CampaignDraft,
  CampaignDraftMessage,
  CampaignDraftPlan,
  CampaignDraftReply,
  CampaignInput,
} from '@/types/types';

export type Step = 1 | 2 | 3;

const DRAFT_FAILURE = 'Leadoko can’t set this up right now. Try again later.';
const WHO_FAILURE = 'Couldn’t save who you want to reach.';

/** The brief lead finding works from: what was said, plus the plan as the customer left it. */
function briefText(said: string, plan: CampaignDraft): string {
  const offer = plan.offer ? ` Offering ${plan.offer}.` : '';
  return `${said.trim()} Reach the ${plan.who.toLowerCase()} at ${plan.business.toLowerCase()} in ${plan.place}.${offer}`;
}

/**
 * The three steps of a new campaign: say what it is about, read and change what Leadoko made of it, then save it
 * for later or start sending. Nothing is saved until the last step.
 */
export function useNewCampaign() {
  const router = useRouter();
  const ready = useReadyMailboxes();
  const [step, setStep] = useState<Step>(1);
  const [said, setSaid] = useState('');
  const [thinking, setThinking] = useState(false);
  const [plan, setPlan] = useState<CampaignDraftPlan | null>(null);
  // Leadoko's one question, or its polite no, about what was said on step 1; cleared by the next answer.
  const [asked, setAsked] = useState<CampaignDraftMessage | null>(null);
  const [error, setError] = useState<string | undefined>();
  // What the last press of Save or Start already made, so pressing it again finishes that campaign, never a second.
  const saved = useRef<{ id: string; hasBrief: boolean } | null>(null);

  // Next.js keeps a visited page alive and hidden (React Activity), so without this, "New campaign" would reopen on
  // the last step of the previous one. Hiding the page starts the next visit fresh.
  useLayoutEffect(
    () => () => {
      setStep(1);
      setSaid('');
      setThinking(false);
      setPlan(null);
      setAsked(null);
      setError(undefined);
      saved.current = null;
    },
    []
  );

  const think = useAction<string, CampaignDraftReply>({
    run: (words) => draftCampaign(words),
    invalidates: [],
    failure: DRAFT_FAILURE,
    onSuccess: (reply) => {
      setThinking(false);
      // A question or a no keeps them on step 1 with what they wrote, to answer it and press Next again.
      if (reply.outcome !== 'draft') return setAsked(reply);
      setAsked(null);
      setPlan(reply);
      setStep(2);
    },
    onError: (cause) => {
      setThinking(false);
      setError(errorMessage(cause, DRAFT_FAILURE));
    },
  });

  const refine = useAction<string, CampaignDraftReply>({
    run: (words) => {
      if (!plan) throw new Error(DRAFT_FAILURE);
      const { estimate: _estimate, outcome: _outcome, searched: _searched, widened: _widened, ...current } = plan;
      return draftCampaign(words, current);
    },
    invalidates: [],
    success: (reply) => (reply.outcome === 'draft' ? 'Updated. Change anything else you like.' : ''),
    failure: DRAFT_FAILURE,
    // A change Leadoko cannot make, or needs to ask about, is said in its own words; the plan stays as it was.
    onSuccess: (reply) => (reply.outcome === 'draft' ? setPlan(reply) : showToast(reply.message)),
  });

  const save = useAction<boolean, { id: string; whoError?: string }>({
    // The campaign is saved first, so a failed brief leaves a campaign to add it to; pressing again reuses it.
    run: async (start) => {
      if (!plan) throw new Error('Nothing to save yet.');
      const [first, ...followUps] = defaultSteps();
      const input: CampaignInput = {
        name: plan.name.trim(),
        mailboxIds: [],
        sendFrom: 'all',
        steps: [{ ...first, subject: plan.subject, body: plan.body, offsetDays: 0 }, ...followUps],
      };
      const id = saved.current ? (await updateCampaign(saved.current.id, input)).id : (await createCampaign(input)).id;
      saved.current = { id, hasBrief: saved.current?.hasBrief ?? false };
      let whoError: string | undefined;
      if (!saved.current.hasBrief) {
        try {
          await createBrief({ text: briefText(said, plan), campaignId: id });
          saved.current.hasBrief = true;
        } catch (cause) {
          whoError = errorMessage(cause, WHO_FAILURE);
        }
      }
      // Without a brief there is nobody to email yet, so starting would only be refused: say why and stay here.
      if (start && whoError) throw new Error(`${whoError} Your campaign is saved. Press Start sending to try again.`);
      if (start) await setCampaignSending(id, true);
      return { id, whoError };
    },
    invalidates: [workspaceKeys.campaigns(), workspaceKeys.briefs()],
    success: ({ whoError }, start) =>
      whoError
        ? ''
        : start
          ? 'Sending started. We’ll tell you when someone is interested.'
          : 'Saved for later. Press Start sending when you’re ready.',
    failure: 'Couldn’t save the campaign.',
    onSuccess: ({ id, whoError }) => {
      if (whoError) showToast(whoError, 'error');
      router.push(ROUTES.campaign(id));
    },
  });

  const next = () => {
    if (step === 1) {
      if (said.trim().length < WHO_MIN) return setError('Say a little more about who you want to reach.');
      setError(undefined);
      setThinking(true);
      think.mutate(said.trim());
      return;
    }
    setStep(3);
  };

  return {
    step,
    said,
    setSaid,
    thinking,
    error,
    asked,
    plan,
    changePlan: (patch: Partial<CampaignDraft>) => setPlan((current) => (current ? { ...current, ...patch } : current)),
    next,
    back: () => setStep((current) => (current === 3 ? 2 : 1)),
    refine: { busy: refine.isPending, run: (words: string) => refine.mutate(words) },
    readyAccounts: ready.data?.counts?.ready ?? 0,
    save: {
      busy: save.isPending,
      // Which button was pressed, so only that one shows it is working: true Start sending, false Save for later.
      starting: save.isPending ? save.variables : undefined,
      run: (start: boolean) => save.mutate(start),
    },
  };
}
