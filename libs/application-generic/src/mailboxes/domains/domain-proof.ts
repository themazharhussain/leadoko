import { createHmac } from 'node:crypto';
import { resolveTxt } from 'node:dns/promises';

// The DNS record that proves a workspace controls a domain before it may use a whole-company grant
// (docs/sending.md). The code is different for every workspace and domain, so one company's record can never be
// reused by another workspace, and nobody can work it out without our secret.

const RECORD_PREFIX = '_leadoko';
const VALUE_PREFIX = 'leadoko-verify=';
// A separate use of the auth secret: a code made for this purpose is useless anywhere else.
const PURPOSE = 'leadoko:domain-proof:v1';

export type TxtLookup = (name: string) => Promise<string[][]>;

export function proofRecordName(domain: string): string {
  return `${RECORD_PREFIX}.${domain.toLowerCase()}`;
}

export function proofRecordValue(secret: string, workspaceId: string, provider: string, domain: string): string {
  const code = createHmac('sha256', secret)
    .update(`${PURPOSE}|${workspaceId}|${provider}|${domain.toLowerCase()}`)
    .digest('base64url')
    .slice(0, 32);
  return `${VALUE_PREFIX}${code}`;
}

/** True when the domain publishes exactly the expected value. A missing or different record is false, never an error. */
export async function hasProofRecord(domain: string, expected: string, lookupTxt: TxtLookup = resolveTxt) {
  try {
    const records = await lookupTxt(proofRecordName(domain));
    // A TXT value can come back split into chunks; joined, it is the text that was entered.
    return records.some((chunks) => chunks.join('').trim() === expected);
  } catch {
    return false;
  }
}
