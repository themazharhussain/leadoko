import { z } from 'zod';
import { pageQuerySchema } from '../http/paging.js';
import { ANSWER_BODY_MAX_CHARS } from './limits.js';
import { REPLY_LABELS } from './reply-label.js';

// The shapes the reply routes take and give, as zod, so validation and the docs are one thing (docs/replies.md).

export const REPLY_FILTERS = ['new', 'handled'] as const;
export type ReplyFilter = (typeof REPLY_FILTERS)[number];

export const replyListQuery = pageQuerySchema.extend({
  status: z.enum(REPLY_FILTERS).optional().meta({ description: 'new: waiting for an answer; handled: dealt with' }),
});

export const answerBodySchema = z.object({
  body: z.string().trim().min(1).max(ANSWER_BODY_MAX_CHARS).meta({ description: 'The answer, as plain text' }),
});
export type AnswerBody = z.infer<typeof answerBodySchema>;

export const sentEmailSchema = z.object({ subject: z.string(), body: z.string() });

export const replyViewSchema = z.object({
  id: z.string(),
  // The person who replied, from the lead record; the address when the lead has no name.
  name: z.string(),
  role: z.string().optional(),
  org: z.string(),
  email: z.string(),
  // The reply's own words, a short excerpt (docs/reading.md). Empty when none could be read.
  message: z.string(),
  receivedAt: z.string(),
  handled: z.boolean(),
  // Set when the answer went from Leadoko; absent when the person marked it dealt with by hand.
  answeredAt: z.string().optional(),
  campaignId: z.string(),
  campaignName: z.string(),
  // The campaign email the person answered.
  sentEmail: sentEmailSchema,
  // The email account the reply arrived in, which an answer goes out from.
  fromAddress: z.string().optional(),
  // What the person wants (docs/replies.md, Labels). Absent while unlabelled or when labels are off.
  label: z.enum(REPLY_LABELS).optional(),
});
export type ReplyView = z.infer<typeof replyViewSchema>;

export const replySummarySchema = z.object({
  // Replies waiting for an answer, except those labelled not interested or asked to stop.
  interested: z.number(),
  // Campaign emails sent so far, all time.
  emailsSent: z.number(),
  repliesThisWeek: z.number(),
  // Automatic replies and bounces to campaign emails: the sequence stopped or carried on without anyone's help.
  handledForYou: z.number(),
});
export type ReplySummary = z.infer<typeof replySummarySchema>;
