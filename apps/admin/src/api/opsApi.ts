import { apiRequest } from '@leadoko/ui/utils/apiClient';
import { listPath, type Page, type PageParams } from '@leadoko/ui/utils/paging';
import type { AdminCampaign, Control, Credits, Jobs } from '@/types/types';

/** GET /admin/campaigns?search=&status=&workspaceId=: every campaign across every customer, newest first. */
export function listCampaigns(params: PageParams): Promise<Page<AdminCampaign>> {
  return apiRequest<Page<AdminCampaign>>(listPath('/admin/campaigns', params));
}

/** PATCH /admin/campaigns/:id: pause or resume any customer's campaign (super_admin). Runs as the customer, audited. */
export function setCampaignStatus(campaignId: string, status: 'active' | 'paused'): Promise<{ ok: true }> {
  return apiRequest(`/admin/campaigns/${encodeURIComponent(campaignId)}`, { method: 'PATCH', body: { status } });
}

/** DELETE /admin/campaigns/:id: delete any customer's campaign (super_admin); sending stops at once. */
export function deleteCampaign(campaignId: string): Promise<{ ok: true }> {
  return apiRequest(`/admin/campaigns/${encodeURIComponent(campaignId)}`, { method: 'DELETE' });
}

/** GET /admin/credits: each paid provider's balance (read live) and this month's use. */
export function getCredits(): Promise<Credits> {
  return apiRequest<Credits>('/admin/credits');
}

/** GET /admin/jobs: every queue's depth, and failed jobs grouped by reason. Short lists, not paged. */
export function getJobs(): Promise<Jobs> {
  return apiRequest<Jobs>('/admin/jobs');
}

/** POST /admin/jobs/:queue/retry-failed: every failed job in the queue runs again (audited). */
export function retryFailed(queue: string): Promise<{ queue: string; retried: number }> {
  return apiRequest<{ queue: string; retried: number }>(`/admin/jobs/${encodeURIComponent(queue)}/retry-failed`, {
    method: 'POST',
  });
}

/** GET /admin/controls: the switches as the engine booted with them. They change in the server settings only. */
export function listControls(): Promise<Control[]> {
  return apiRequest<Control[]>('/admin/controls');
}

export type StaffMember = { userId: string; email: string; name: string };

/** Every super admin. */
export async function listStaff(): Promise<StaffMember[]> {
  return (await apiRequest<{ items: StaffMember[] }>('/admin/staff')).items;
}

/** Makes `email` a super admin; an account is made if they have none, and they sign in with the emailed link. */
export function addStaff(email: string) {
  return apiRequest<{ userId: string; created: boolean }>('/admin/staff', { method: 'POST', body: { email } });
}

/** Takes the super admin role back; it ends on their next click. */
export function removeStaff(userId: string) {
  return apiRequest<{ ok: true }>(`/admin/staff/${encodeURIComponent(userId)}`, { method: 'DELETE' });
}
