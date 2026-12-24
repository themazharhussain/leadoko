import { apiRequest } from '@leadoko/ui/utils/apiClient';
import type { EmailSuggestion, Tone } from '@/types/types';

export type SuggestRequest = {
  /** Who the campaign is for, in the customer's words. */
  who: string;
  tone: Tone;
  /** 0 for the first suggestion, then 1, 2… so each press gives a different version. */
  variant: number;
};

/**
 * "Write it for me": a short first email in the chosen tone, with {{firstName}} and {{company}} tags. Written by
 * Claude on the server, which rate limits it per workspace; the browser never holds an AI key.
 */
export function suggestEmail(request: SuggestRequest): Promise<EmailSuggestion> {
  return apiRequest<EmailSuggestion>('/writing/email', { method: 'POST', body: request });
}

/** "Write it for me" on a reply: a short answer to what they said, in the customer's voice. */
export function suggestReply(replyId: string): Promise<{ body: string }> {
  return apiRequest<{ body: string }>('/writing/reply', { method: 'POST', body: { replyId } });
}
