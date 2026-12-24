'use client';

import { usePeekCount } from '@leadoko/ui/hooks/usePeekCount';
import { formatNumber } from '@leadoko/ui/utils/format';
import { MAX_PAGE_SIZE } from '@leadoko/ui/utils/paging';
import { useQuery } from '@tanstack/react-query';
import { getBilling, listPlans } from '../data/billingApi';
import { getCredits, listBriefs } from '../data/briefsApi';
import { getCampaign, listCampaigns } from '../data/campaignsApi';
import { listDoNotContactLists } from '../data/doNotContactApi';
import { getConnectMethods, listMailboxes } from '../data/mailboxesApi';
import { workspaceKeys } from '../data/queryKeys';
import { getInterestedSummary } from '../data/repliesApi';
import { getBusiness } from '../data/settingsApi';
import { getTemplate, listTemplates } from '../data/templatesApi';

export const useBusiness = () => useQuery({ queryKey: workspaceKeys.settings(), queryFn: getBusiness });

export const useCampaign = (campaignId: string) =>
  useQuery({ queryKey: workspaceKeys.campaign(campaignId), queryFn: () => getCampaign(campaignId) });

/** Who a campaign reaches: the brief Leadoko finds people from, if one has been written. */
export const useCampaignBrief = (campaignId: string) =>
  useQuery({
    queryKey: [...workspaceKeys.briefs(), 'campaign', campaignId],
    queryFn: async () => (await listBriefs({ campaignId, limit: 1 })).items[0] ?? null,
  });

/** The trial or plan, emails used, renewal and card: Settings > Your plan. */
export const useBilling = () => useQuery({ queryKey: workspaceKeys.billing(), queryFn: getBilling });

/** The plans on sale, read from Stripe; they change rarely, so they are kept for 5 minutes. */
export const usePlans = ({ enabled = true } = {}) =>
  useQuery({ queryKey: workspaceKeys.plans(), queryFn: listPlans, staleTime: 5 * 60_000, enabled });

/** The current period's emails. */
export const useCredits = () => useQuery({ queryKey: workspaceKeys.credits(), queryFn: getCredits });

export const useTemplate = (templateId: string | undefined) =>
  useQuery({
    queryKey: workspaceKeys.template(templateId ?? ''),
    queryFn: () => getTemplate(templateId ?? ''),
    enabled: Boolean(templateId),
  });

export const useConnectMethods = () =>
  useQuery({
    queryKey: workspaceKeys.connectMethods(),
    queryFn: getConnectMethods,
    staleTime: Number.POSITIVE_INFINITY,
  });

/** The numbers across the top of Interested, shared with the nav so both show the same count. */
export const useInterestedSummary = () =>
  useQuery({ queryKey: workspaceKeys.repliesSummary(), queryFn: getInterestedSummary });

/** People who replied and haven't had an answer: the red count beside Interested, from the real summary. */
export function useTalkCount(): { count: number; label: string | null } {
  const count = useInterestedSummary().data?.interested ?? 0;
  return { count, label: count ? formatNumber(count) : null };
}

/** The email accounts ready to send, for a new campaign to send from. One page of the largest size, like the picker. */
export const useReadyMailboxes = () =>
  useQuery({
    queryKey: [...workspaceKeys.mailboxes(), 'ready'],
    queryFn: () => listMailboxes({ status: 'ready', limit: MAX_PAGE_SIZE }),
  });

/**
 * Can a campaign start? `none` until an email account is connected, `warming` until the first one is ready to send,
 * `undefined` while still asking. The server refuses a start too; this only says it first.
 */
export function useSendingReadiness(): 'none' | 'warming' | 'ready' | undefined {
  const ready = useReadyMailboxes().data;
  const { data: any } = useQuery({
    queryKey: [...workspaceKeys.mailboxes(), 'peek', {}],
    queryFn: () => listMailboxes({ limit: 1 }),
  });
  if (ready?.items.length) return 'ready';
  if (!ready || !any) return undefined;
  return any.items.length ? 'warming' : 'none';
}

/** Inboxes that stopped working and need signing in again: the amber count beside Settings. */
export const useHelpCount = () => usePeekCount(workspaceKeys.mailboxes(), listMailboxes, { status: 'reconnect' });

/**
 * Campaigns and saved emails as choices in a dropdown. One page of the largest size: a dropdown can't page, and
 * nobody picks from more than a hundred.
 */
export const useCampaignChoices = () =>
  useQuery({
    queryKey: [...workspaceKeys.campaigns(), 'choices'],
    queryFn: () => listCampaigns({ limit: MAX_PAGE_SIZE }),
  }).data?.items ?? [];

export const useTemplateChoices = () =>
  useQuery({
    queryKey: [...workspaceKeys.templates(), 'choices'],
    queryFn: () => listTemplates({ limit: MAX_PAGE_SIZE }),
  }).data?.items ?? [];

/** Entries on every do not contact list, for the count on its tab. */
export function useDoNotContactCount(): number | undefined {
  const { data } = useQuery({
    queryKey: [...workspaceKeys.doNotContact(), 'count'],
    queryFn: () => listDoNotContactLists({ limit: MAX_PAGE_SIZE }),
  });
  return data?.items.reduce((sum, list) => sum + list.entries, 0);
}
