import { z } from 'zod';

// Each workspace brings its own key for every paid provider. Pure helpers: which providers there are, how a key is
// bound to its owner, what is shown of it and what is accepted as input.

export const KEY_PROVIDERS = ['hunter', 'anthropic', 'millionverifier'] as const;
export type KeyProvider = (typeof KEY_PROVIDERS)[number];

export const KEY_MISSING_CODE = {
  hunter: 'HUNTER_KEY_MISSING',
  anthropic: 'ANTHROPIC_KEY_MISSING',
  millionverifier: 'MILLIONVERIFIER_KEY_MISSING',
} as const satisfies Record<KeyProvider, string>;

// Keys are letters, digits and a few separators. Anything else is a paste mistake, never sent to a provider.
const KEY_MIN_LENGTH = 16;
const KEY_MAX_LENGTH = 200;
const LAST_CHARACTERS_SHOWN = 4;

export const providerKeyParam = z.enum(KEY_PROVIDERS);

export const providerKeyBody = z.object({
  apiKey: z
    .string()
    .trim()
    .min(KEY_MIN_LENGTH, 'That key is too short. Copy the whole key from the provider.')
    .max(KEY_MAX_LENGTH, 'That key is too long. Copy only the key.')
    .regex(/^[A-Za-z0-9._~+-]+$/, 'A key has only letters, numbers and - _ . characters. Check for spaces or quotes.'),
});

export const providerKeyView = z.object({
  provider: providerKeyParam,
  isSet: z.boolean(),
  last4: z.string().nullable(),
  setBy: z.string().nullable().meta({ description: 'Display name of the person who added the key' }),
  setAt: z.iso.datetime().nullable(),
});
export type ProviderKeyView = z.infer<typeof providerKeyView>;

export const providerKeysReply = z.object({
  items: z.array(providerKeyView),
  canManage: z.boolean().meta({ description: 'Only owners and admins can add, replace or remove keys' }),
});

/**
 * What the sealed key is bound to. A sealed key copied to another workspace's row, or to another provider's, fails to
 * open because this text is part of what the encryption authenticates.
 */
export function keyContext(workspaceId: string, provider: KeyProvider): string {
  return `provider-key:v1:${workspaceId}:${provider}`;
}

/** The only part of a key that is ever shown again. */
export function lastFour(apiKey: string): string {
  return apiKey.slice(-LAST_CHARACTERS_SHOWN);
}

export function emptyView(provider: KeyProvider): ProviderKeyView {
  return { provider, isSet: false, last4: null, setBy: null, setAt: null };
}
