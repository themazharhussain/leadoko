import { createHmac, timingSafeEqual } from 'node:crypto';
import { isId } from '@leadoko/dal/ids';

// The signed ticket inside an open pixel's address (CLAUDE.md, Authentication and tokens): its one purpose is
// "open", it carries only the id of the send it belongs to, and nothing about where to go, so it cannot redirect.
// It never expires: an email opened months later still counts.

const PURPOSE = 'open';
const ID_BYTES = 16;
const SIGNATURE_BYTES = 32;

export function signOpenTicket(sendId: string, secret: string): string {
  if (!isId(sendId)) throw new Error('Ticket needs a send id');
  const payload = Buffer.from(sendId.replace(/-/g, ''), 'hex');
  return Buffer.concat([payload, sign(payload, secret)]).toString('base64url');
}

/** The send id inside a ticket we signed, or null for anything else (a `.gif` ending is allowed and ignored). */
export function verifyOpenTicket(ticket: string, secret: string): string | null {
  const bare = ticket.replace(/\.gif$/i, '');
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(bare)) return null;
  const bytes = Buffer.from(bare, 'base64url');
  if (bytes.length !== ID_BYTES + SIGNATURE_BYTES) return null;
  const payload = bytes.subarray(0, ID_BYTES);
  if (!timingSafeEqual(bytes.subarray(ID_BYTES), sign(payload, secret))) return null;
  const hex = payload.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function sign(payload: Buffer, secret: string): Buffer {
  return createHmac('sha256', secret).update(PURPOSE).update(payload).digest();
}
