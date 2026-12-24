import { apiRequest } from '@leadoko/ui/utils/apiClient';
import { listPath, type Page, type PageParams } from '@leadoko/ui/utils/paging';
import type { InterestedSummary, Reply } from '@/types/types';

/** People who replied to a campaign email, newest first. `status`: new (waiting for an answer) or handled. */
export function listReplies(params: PageParams): Promise<Page<Reply>> {
  return apiRequest<Page<Reply>>(listPath('/replies', params));
}

/** Queues the answer from the customer's own mailbox, in the same thread, with their signature. */
export function sendReply(replyId: string, body: string): Promise<void> {
  return apiRequest<void>(`/replies/${encodeURIComponent(replyId)}/answer`, { method: 'POST', body: { body } });
}

export function markHandled(replyId: string): Promise<void> {
  return apiRequest<void>(`/replies/${encodeURIComponent(replyId)}/handled`, { method: 'POST' });
}

/** The strip across the top of Interested, and the count beside it in the nav. */
export function getInterestedSummary(): Promise<InterestedSummary> {
  return apiRequest<InterestedSummary>('/replies/summary');
}
