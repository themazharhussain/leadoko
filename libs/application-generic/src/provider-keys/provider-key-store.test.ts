import { randomBytes } from 'node:crypto';
import type { Db } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../config/config.js';
import { ProviderKeyStore } from './provider-key-store.js';
import type { KeyProvider } from './provider-keys.js';

// A table of sealed keys standing in for provider_keys, so the binding to workspace and provider is tested for real.
function setup() {
  const rows: { workspaceId: string; provider: string; sealed: string }[] = [];
  const db = {
    providerKey: {
      findFirst: async ({ where }: { where: { workspaceId: string; provider: string } }) =>
        rows.find((row) => row.workspaceId === where.workspaceId && row.provider === where.provider) ?? null,
    },
  } as unknown as Db;
  const config = { MAILBOX_ENCRYPTION_KEY: randomBytes(32).toString('base64') } as Pick<
    AppConfig,
    'MAILBOX_ENCRYPTION_KEY'
  >;
  const store = new ProviderKeyStore(db, config);
  const put = (workspaceId: string, provider: KeyProvider, apiKey: string) =>
    rows.push({ workspaceId, provider, sealed: store.seal(workspaceId, provider, apiKey) });
  return { store, rows, put };
}

describe('ProviderKeyStore', () => {
  const workspace = newId();
  const other = newId();

  it('opens the key of the workspace and provider it was sealed for, and never stores it as plain text', () => {
    const { store, rows, put } = setup();
    put(workspace, 'hunter', 'hunter-key-0123456789');
    expect(rows[0]?.sealed).not.toContain('hunter-key');
    return expect(store.find(workspace, 'hunter')).resolves.toBe('hunter-key-0123456789');
  });

  it('answers null when there is no key, and require names the missing key', async () => {
    const { store } = setup();
    expect(await store.find(workspace, 'hunter')).toBeNull();
    expect(await store.has(workspace, 'hunter')).toBe(false);
    await expect(store.require(workspace, 'hunter')).rejects.toMatchObject({ code: 'HUNTER_KEY_MISSING' });
    await expect(store.require(workspace, 'anthropic')).rejects.toMatchObject({ code: 'ANTHROPIC_KEY_MISSING' });
    await expect(store.require(workspace, 'millionverifier')).rejects.toMatchObject({
      code: 'MILLIONVERIFIER_KEY_MISSING',
    });
  });

  it('cannot open a sealed key copied to another workspace or another provider', async () => {
    const { store, rows, put } = setup();
    put(workspace, 'hunter', 'hunter-key-0123456789');
    const sealed = rows[0]?.sealed ?? '';
    rows.push({ workspaceId: other, provider: 'hunter', sealed });
    rows.push({ workspaceId: workspace, provider: 'anthropic', sealed });

    expect(await store.find(other, 'hunter')).toBeNull();
    expect(await store.find(workspace, 'anthropic')).toBeNull();
    await expect(store.require(other, 'hunter')).rejects.toMatchObject({ code: 'HUNTER_KEY_MISSING' });
  });
});
