import { z } from 'zod';
import type { Verification } from '../shared/person.schema.js';

// MillionVerifier's single-check API (developer.millionverifier.com, Single API v3, read 3 Nov 2026). Pure: building
// the request and reading the reply need no network.

export const MILLIONVERIFIER_BASE_URL = 'https://api.millionverifier.com/api/v3';

/** The query for GET /api/v3: the key, the address and how long the checker may wait for the mail server. */
export function verifyQuery(apiKey: string, email: string, timeoutSeconds: number): URLSearchParams {
  return new URLSearchParams({ api: apiKey, email, timeout: String(timeoutSeconds) });
}

// result: ok | catch_all | unknown | disposable | invalid | error. The page lists these through its demo keys rather
// than as an enum, so an unseen word is read as unknown, never as valid.
const verifyReplySchema = z.object({
  email: z.string().nullish(),
  result: z.string().nullish(),
  quality: z.string().nullish(),
  subresult: z.string().nullish(),
  credits: z.number().nullish(),
  error: z.string().nullish(),
});

export type VerifyReply = { verification: Verification; credits: number | null; failed: boolean };

/**
 * outreach.md §6: valid goes ahead, risky (catch-all) only if the customer allows it, invalid never. A checker error
 * or an unknown result holds the address (§10: hold unchecked, retry later) and is never a verdict.
 */
export function parseVerifyReply(json: unknown): VerifyReply {
  const reply = verifyReplySchema.parse(json);
  const credits = reply.credits ?? null;
  if (reply.error) return { verification: 'unknown', credits, failed: true };
  return { verification: verificationFromResult(reply.result ?? ''), credits, failed: reply.result === 'error' };
}

export function verificationFromResult(result: string): Verification {
  switch (result) {
    case 'ok':
      return 'valid';
    case 'catch_all':
      return 'risky';
    case 'invalid':
    case 'disposable':
      return 'invalid';
    default:
      return 'unknown';
  }
}

const creditsReplySchema = z.object({ credits: z.number() });

/** The balance from GET /api/v3/credits?api=KEY. */
export function parseCreditsReply(json: unknown): number {
  return creditsReplySchema.parse(json).credits;
}
