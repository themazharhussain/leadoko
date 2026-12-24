import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import { LEAD_AI_MAX_RETRIES, LEAD_AI_MAX_TOKENS, LEAD_AI_TIMEOUT_MS } from '../limits.js';
import { withThinkingOff } from './thinking-off.js';

// The only code that calls Claude for lead work, writing help and the campaign draft, with the workspace's own key.
// Behind a factory so tests use a fake and nothing is ever spent in a test. The key is handed over per call and held
// only by the client of that call.

export const LEAD_AI = Symbol('LEAD_AI');

export type AiPrompt = { system: string; user: string };
export type AiAnswer = { text: string | null; model: string; inputTokens: number; outputTokens: number };
// temperature 0: the same question gets the same answer, for work a customer would notice changing (drafts).
export type AskOptions = { temperature?: number };
export type LeadAi = { ask(prompt: AiPrompt, format: z.ZodType, options?: AskOptions): Promise<AiAnswer> };
export type LeadAiFactory = (apiKey: string, model: string) => LeadAi;

export const anthropicLeadAi: LeadAiFactory = (apiKey, model) => {
  const client = new Anthropic({ apiKey, timeout: LEAD_AI_TIMEOUT_MS, maxRetries: LEAD_AI_MAX_RETRIES });
  return {
    async ask(prompt, format, options = {}) {
      const { type, schema } = zodOutputFormat(format);
      const send = (temperature: number | undefined) =>
        withThinkingOff(model, (thinking) =>
          client.messages.create({
            model,
            max_tokens: LEAD_AI_MAX_TOKENS,
            thinking,
            ...(temperature === undefined ? {} : { temperature }),
            system: prompt.system,
            messages: [{ role: 'user', content: prompt.user }],
            output_config: { effort: 'low', format: { type, schema } },
          })
        );
      // A model that will not take a temperature with this setting is asked again without one, rather than failing.
      const message = await send(options.temperature).catch((error: unknown) => {
        if (options.temperature === undefined || !isTemperatureRefusal(error)) throw error;
        return send(undefined);
      });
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

function isTemperatureRefusal(error: unknown): boolean {
  const { status, message } = error as { status?: unknown; message?: unknown };
  return status === 400 && typeof message === 'string' && /temperature/i.test(message);
}
