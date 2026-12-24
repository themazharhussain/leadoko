import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { VALKEY } from '../../queues/valkey.module.js';

// The `state` sent to Microsoft or Google and checked when it sends the person back. It lives here, not in the URL, so it
// cannot be forged; it expires in 10 minutes and is deleted on first use, so a link cannot be replayed.

const TTL_SECONDS = 10 * 60;
const KEY_PREFIX = 'oauth:state:';

const oauthState = z.discriminatedUnion('purpose', [
  z.object({
    purpose: z.literal('microsoft_signin'),
    userId: z.string(),
    workspaceId: z.string(),
    verifier: z.string(),
    // Set when reconnecting: the person must sign in as this inbox again.
    mailboxId: z.string().optional(),
    // Set when a super admin connects one of our own seed inboxes: the callback authorises by platform role, not
    // workspace membership, marks the inbox as a seed, and returns to the admin Seeds page (docs/admin.md).
    seed: z.boolean().optional(),
  }),
  // The Microsoft admin signs in first, proving their organisation and role (microsoft-org-admin.ts)...
  z.object({
    purpose: z.literal('microsoft_org_admin'),
    userId: z.string(),
    workspaceId: z.string(),
    grantId: z.string(),
    verifier: z.string(),
    seed: z.boolean().optional(),
  }),
  // ...then approves. Made only after that sign-in passed.
  z.object({
    purpose: z.literal('microsoft_org'),
    userId: z.string(),
    workspaceId: z.string(),
    grantId: z.string(),
    seed: z.boolean().optional(),
  }),
  z.object({
    purpose: z.literal('google_admin'),
    userId: z.string(),
    workspaceId: z.string(),
    nonce: z.string(),
    // Set when signing in again for an existing connection: the admin must be on this domain.
    domain: z.string().optional(),
  }),
]);

export type OAuthState = z.infer<typeof oauthState>;

@Injectable()
export class OAuthStateStore {
  constructor(@Inject(VALKEY) private readonly valkey: Redis) {}

  async create(state: OAuthState): Promise<string> {
    const token = randomBytes(24).toString('base64url');
    await this.valkey.set(KEY_PREFIX + token, JSON.stringify(state), 'EX', TTL_SECONDS);
    return token;
  }

  /** Returns the state once and deletes it in the same step, so two callbacks can never both use it. */
  async consume(token: string): Promise<OAuthState | null> {
    if (!/^[\w-]{20,64}$/.test(token)) return null;
    const raw = await this.valkey.getdel(KEY_PREFIX + token);
    if (!raw) return null;
    const parsed = oauthState.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  }
}
