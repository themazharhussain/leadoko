import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import { reviewVerdict } from './review.js';
import { writtenThread } from './write-prompt.js';

// The only code that calls Claude for the warm-up library: Anthropic's batch API, half the price of single calls and
// fine for work nobody waits on. Behind an interface so tests use a fake and nothing is ever spent in a test.

export const LIBRARY_AI = Symbol('LIBRARY_AI');

export type LibraryJob = 'write' | 'review';
export type LibraryRequest = { customId: string; job: LibraryJob; system: string; user: string };
export type LibraryResult = { customId: string; text: string | null; inputTokens: number; outputTokens: number };

export type LibraryAi = {
  /** Starts one batch and answers its id. */
  start(requests: LibraryRequest[]): Promise<string>;
  /** True once every request in the batch has an answer (or failed). */
  ended(batchId: string): Promise<boolean>;
  /** Each request's JSON text, or null when it failed, was refused or cut short. In any order. */
  results(batchId: string): AsyncIterable<LibraryResult>;
};

const MAX_TOKENS: Record<LibraryJob, number> = { write: 4000, review: 1000 };
// Only the JSON schema goes to the API; the helper's parse function stays here.
const FORMATS: Record<LibraryJob, z.ZodType> = { write: writtenThread, review: reviewVerdict };

export function anthropicLibraryAi(apiKey: string, model: string): LibraryAi {
  const client = new Anthropic({ apiKey });
  return {
    async start(requests) {
      const batch = await client.messages.batches.create({
        requests: requests.map((request) => ({
          custom_id: request.customId,
          params: {
            model,
            max_tokens: MAX_TOKENS[request.job],
            system: request.system,
            messages: [{ role: 'user', content: request.user }],
            output_config: { effort: 'low', format: schemaOnly(request.job) },
          },
        })),
      });
      return batch.id;
    },
    async ended(batchId) {
      return (await client.messages.batches.retrieve(batchId)).processing_status === 'ended';
    },
    async *results(batchId) {
      for await (const entry of await client.messages.batches.results(batchId)) {
        if (entry.result.type !== 'succeeded') {
          yield { customId: entry.custom_id, text: null, inputTokens: 0, outputTokens: 0 };
          continue;
        }
        const message = entry.result.message;
        const usable = message.stop_reason === 'end_turn';
        const text = message.content.find((block) => block.type === 'text')?.text ?? null;
        yield {
          customId: entry.custom_id,
          text: usable ? text : null,
          inputTokens: message.usage.input_tokens,
          outputTokens: message.usage.output_tokens,
        };
      }
    },
  };
}

function schemaOnly(job: LibraryJob) {
  const { type, schema } = zodOutputFormat(FORMATS[job]);
  return { type, schema };
}
