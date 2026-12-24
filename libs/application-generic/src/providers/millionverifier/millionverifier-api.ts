import { z } from 'zod';
import type { Verification } from '../shared/person.schema.js';

// MillionVerifier's single-check API (developer.millionverifier.com, Single API v3, read 3 Nov 2026; replies checked
// against its demo keys 24 Dec 2026). Pure: building the request and reading the reply need no network.

export const MILLIONVERIFIER_BASE_URL = 'https://api.millionverifier.com/api/v3';

/** The query for GET /api/v3: the key, the address and how long the checker may wait for the mail server. */
export function verifyQuery(apiKey: string, email: string, timeoutSeconds: number): URLSearchParams {
  return new URLSearchParams({ api: apiKey, email, timeout: String(timeoutSeconds) });
}

// result: ok | catch_all | unknown | unverified | disposable | invalid | error. The page lists these through its demo
// keys rather than as an enum, so an unseen word is read as unknown, never as valid.
const verifyReplySchema = z.object({
  email: z.string().nullish(),
  result: z.string().nullish(),
  quality: z.string().nullish(),
  subresult: z.string().nullish(),
  credits: z.number().nullish(),
  error: z.string().nullish(),
});

// Every failure comes back as HTTP 200 with `result: "error"` and a sentence in `error`, e.g. "Apikey not found",
// "Insufficient credits", "IP address blocked", "Internal error". Only the first two are the customer's to fix.
export type VerifyProblem = 'key_invalid' | 'no_credits' | 'failed';

export type VerifyReply = {
  verification: Verification;
  credits: number | null;
  failed: boolean;
  problem: VerifyProblem | null;
};

/** What MillionVerifier's error sentence means for us. The credits route words it `apikey_not_found`. */
export function problemFrom(error: string): VerifyProblem {
  if (/api[\s_]?key/i.test(error)) return 'key_invalid';
  if (/credit/i.test(error)) return 'no_credits';
  return 'failed';
}

/**
 * docs/leads.md: valid goes ahead, risky (catch-all) only if the customer allows it, invalid never. A checker error
 * or an unknown result holds the address (hold unchecked, retry later) and is never a verdict.
 */
export function parseVerifyReply(json: unknown): VerifyReply {
  const reply = verifyReplySchema.parse(json);
  const credits = reply.credits ?? null;
  if (reply.error) return { verification: 'unknown', credits, failed: true, problem: problemFrom(reply.error) };
  const failed = reply.result === 'error';
  return {
    verification: verificationFromResult(reply.result ?? ''),
    credits,
    failed,
    problem: failed ? 'failed' : null,
  };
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
