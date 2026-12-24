import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { JobsOptions } from 'bullmq';
import type { AppConfig } from '../config/config.js';
import { withThinkingOff } from '../providers/ai/thinking-off.js';
import { REPLY_AI_JOB_ATTEMPTS } from './limits.js';
import { type ReplyPrompt, replyVerdictSchema } from './reply-label.js';

// The only code that calls Claude about a reply, with the workspace's own key. Behind a factory so tests use a fake and
// nothing is ever spent in a test.

export const REPLY_AI = Symbol('REPLY_AI');

export type ReplyAiAnswer = { text: string | null; model: string; inputTokens: number; outputTokens: number };
export type ReplyAi = { ask(prompt: ReplyPrompt): Promise<ReplyAiAnswer> };
export type ReplyAiFactory = (apiKey: string, model: string) => ReplyAi;

// The answer is a few words of JSON; thinking is off, so this is all the output there is.
const MAX_TOKENS = 200;
const TIMEOUT_MS = 10_000;
// One SDK retry rides out a blip; the job's own retries cover the rest.
const MAX_RETRIES = 1;
const RETRY_BACKOFF_MS = 30_000;

/** REPLY_AI spends the workspace's own money, so it needs its own switch and paid calls allowed (and the key). */
export function isReplyAiOn(config: Pick<AppConfig, 'REPLY_AI' | 'PAID_CALLS_DISABLED'>): boolean {
  return config.REPLY_AI && !config.PAID_CALLS_DISABLED;
}

/** One question per stored reply; the job carries only ids, so the reply's words never sit on the queue. */
export function replyLabelJobOptions(inboundId: string): JobsOptions {
  return {
    jobId: `reply-label-${inboundId}`,
    attempts: REPLY_AI_JOB_ATTEMPTS,
    backoff: { type: 'exponential', delay: RETRY_BACKOFF_MS },
    removeOnComplete: true,
  };
}

export const anthropicReplyAi: ReplyAiFactory = (apiKey, model) => {
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: MAX_RETRIES });
  const { type, schema } = zodOutputFormat(replyVerdictSchema);
  return {
    async ask(prompt) {
      const message = await withThinkingOff(model, (thinking) =>
        client.messages.create({
          model,
          max_tokens: MAX_TOKENS,
          thinking,
          system: prompt.system,
          messages: [{ role: 'user', content: prompt.user }],
          output_config: { effort: 'low', format: { type, schema } },
        })
      );
      // A refusal or a cut-off answer is no answer.
      const usable = message.stop_reason === 'end_turn';
      const text = message.content.find((block) => block.type === 'text')?.text ?? null;
      return {
        text: usable ? text : null,
        model: message.model,
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
      };
    },
  };
};
