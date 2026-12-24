import { z } from 'zod';
import { idSchema } from '../http/parse-body.js';
import { WRITING_VARIANT_MAX, WRITING_WHO_MAX_CHARS } from '../replies/limits.js';
import { TONES } from './writing-prompts.js';

// The shapes the writing routes take and give, as zod, so validation and the docs are one thing.

export const emailAskSchema = z.object({
  who: z.string().trim().min(1).max(WRITING_WHO_MAX_CHARS).meta({ description: 'Who the campaign is for' }),
  tone: z.enum(TONES),
  variant: z.number().int().min(0).max(WRITING_VARIANT_MAX).default(0),
});
export type EmailAskBody = z.infer<typeof emailAskSchema>;

export const replyAskSchema = z.object({ replyId: idSchema });

export const emailSuggestionReply = z.object({ subject: z.string(), body: z.string() });
export const replySuggestionReply = z.object({ body: z.string() });
