import { apiRequest } from '@leadoko/ui/utils/apiClient';
import { listPath, type Page, type PageParams } from '@leadoko/ui/utils/paging';
import type { Campaign, CampaignDraft, CampaignDraftReply, CampaignInput, Lead, LeadImportResult } from '@/types/types';

/** Campaigns and the people in them (libs/campaigns, libs/leads on the API). */

const campaignPath = (campaignId: string, rest = '') => `/campaigns/${encodeURIComponent(campaignId)}${rest}`;

/** GET /campaigns?status=&search=: one page, newest first. */
export function listCampaigns(params: PageParams): Promise<Page<Campaign>> {
  return apiRequest<Page<Campaign>>(listPath('/campaigns', params));
}

export function getCampaign(campaignId: string): Promise<Campaign> {
  return apiRequest<Campaign>(campaignPath(campaignId));
}

/**
 * "Tell us about your campaign": what the customer said becomes a draft, written by Claude on the server. With
 * `current`, the words are a change to that draft ("call it Dorset salons, and make the email shorter").
 */
export function draftCampaign(said: string, current?: CampaignDraft): Promise<CampaignDraftReply> {
  return apiRequest<CampaignDraftReply>('/campaigns/draft', { method: 'POST', body: { said, current } });
}

/** Saves a new campaign as a draft; it sends nothing until it is started. */
export function createCampaign(input: CampaignInput): Promise<Campaign> {
  return apiRequest<Campaign>('/campaigns', { method: 'POST', body: input });
}

export function updateCampaign(campaignId: string, patch: Partial<CampaignInput>): Promise<Campaign> {
  return apiRequest<Campaign>(campaignPath(campaignId), { method: 'PATCH', body: patch });
}

/** Start (or start again) and pause. Pausing gives back any email already planned for today. */
export function setCampaignSending(campaignId: string, sending: boolean): Promise<Campaign> {
  return apiRequest<Campaign>(campaignPath(campaignId, sending ? '/start' : '/pause'), { method: 'POST' });
}

/** Stops sending at once. Replies already received stay in Interested. */
export function deleteCampaign(campaignId: string): Promise<void> {
  return apiRequest<void>(campaignPath(campaignId), { method: 'DELETE' });
}

/** GET /campaigns/:id/leads?status=&search=: the people in a campaign, newest first. */
export function listLeads(campaignId: string, params: PageParams): Promise<Page<Lead>> {
  return apiRequest<Page<Lead>>(listPath(campaignPath(campaignId, '/leads'), params));
}

/** Adds people from a CSV (a header row names the columns). Blocked, locked and repeated addresses are left out. */
export function importLeads(campaignId: string, csv: string): Promise<LeadImportResult> {
  return apiRequest<LeadImportResult>(campaignPath(campaignId, '/leads/import'), { method: 'POST', body: { csv } });
}
