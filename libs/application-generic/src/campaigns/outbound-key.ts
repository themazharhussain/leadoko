import { createHash } from 'node:crypto';
import { isId } from '@leadoko/dal/ids';

// The outbound_emails key of one campaign step for one lead. The same intent always maps to the same key, which is
// what makes the reservation unique (CLAUDE.md, Send Outcome Loop).

const PREFIX = 'campaign';

export type OutboundKey = { campaignId: string; leadId: string; step: number };

/**
 * The `sends` row id for a key: the same uuid every time, so a replanned step and its pixel always agree. Version 8
 * (custom) bits mark it as made from a hash, not from the time like the ids Prisma makes.
 */
export function sendIdFor(key: string): string {
  const bytes = createHash('sha256').update(key).digest().subarray(0, 16);
  bytes[6] = 0x80 | ((bytes[6] ?? 0) & 0x0f);
  bytes[8] = 0x80 | ((bytes[8] ?? 0) & 0x3f);
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function outboundKey(key: OutboundKey): string {
  return `${PREFIX}:${key.campaignId}:${key.leadId}:${key.step}`;
}

/** The ids inside a campaign key, or null for a warm-up or test key. */
export function parseOutboundKey(key: string): OutboundKey | null {
  const [prefix, campaignId, leadId, step] = key.split(':');
  if (prefix !== PREFIX || !campaignId || !leadId || step === undefined) return null;
  if (!isId(campaignId) || !isId(leadId) || !/^\d+$/.test(step)) return null;
  return { campaignId, leadId, step: Number(step) };
}
