import { apiRequest } from '@leadoko/ui/utils/apiClient';

// The sending plan (backend /workspaces/current/sending-plan): how many emails a day this workspace aims to send.
// The Email accounts page turns it into how many domains and accounts to buy; a first campaign is gated until set.

export const getSendingPlan = () => apiRequest<{ perDay: number | null }>('/workspaces/current/sending-plan');

export const saveSendingPlan = (perDay: number) =>
  apiRequest<{ perDay: number }>('/workspaces/current/sending-plan', { method: 'PUT', body: { perDay } });
