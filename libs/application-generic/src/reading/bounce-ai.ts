import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { AppConfig } from '../config/config.js';
import { withThinkingOff } from '../providers/ai/thinking-off.js';
import { type BouncePrompt, bounceVerdictSchema } from './bounce-ai-prompt.js';

// The only code that calls Claude about a bounce, with the workspace's own key. Behind a factory so tests use a fake
// and nothing is ever spent in a test.

export const BOUNCE_AI = Symbol('BOUNCE_AI');

export type BounceAiAnswer = { text: string | null; model: string; inputTokens: number; outputTokens: number };
export type BounceAi = { ask(prompt: BouncePrompt): Promise<BounceAiAnswer> };
export type BounceAiFactory = (apiKey: string, model: string) => BounceAi;

// The answer is a few words of JSON; thinking is off, so this is all the output there is.
const MAX_TOKENS = 200;
// Off the read path, so 10 s is enough and still keeps a storm from piling up.
const TIMEOUT_MS = 10_000;
// One SDK retry rides out a blip; the job's own retries cover the rest.
const MAX_RETRIES = 1;

/** BOUNCE_AI spends the workspace's own money, so it needs its own switch and paid calls allowed (and the key). */
export function isBounceAiOn(config: Pick<AppConfig, 'BOUNCE_AI' | 'PAID_CALLS_DISABLED'>): boolean {
  return config.BOUNCE_AI && !config.PAID_CALLS_DISABLED;
}

export const anthropicBounceAi: BounceAiFactory = (apiKey, model) => {
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: MAX_RETRIES });
  const { type, schema } = zodOutputFormat(bounceVerdictSchema);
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
