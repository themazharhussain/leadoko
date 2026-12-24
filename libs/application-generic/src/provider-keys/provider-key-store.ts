import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { openSecret, type SecretKey, sealSecret, secretKeyFromBase64 } from '../crypto/secrets.js';
import { AppError } from '../errors/error-codes.js';
import { KEY_MISSING_CODE, type KeyProvider, keyContext } from './provider-keys.js';

/**
 * The only code that seals and opens a workspace's provider key. A key is opened inside the call that is about to use
 * it, handed to the provider client and dropped; nothing keeps it, logs it or returns it from a route.
 */
@Injectable()
export class ProviderKeyStore {
  private readonly secretKey: SecretKey;

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(APP_CONFIG) config: Pick<AppConfig, 'MAILBOX_ENCRYPTION_KEY'>
  ) {
    this.secretKey = secretKeyFromBase64(config.MAILBOX_ENCRYPTION_KEY);
  }

  /** The text stored for a key: bound to this workspace and provider. */
  seal(workspaceId: string, provider: KeyProvider, apiKey: string): string {
    return sealSecret(apiKey, this.secretKey, keyContext(workspaceId, provider));
  }

  /** The workspace's key, or null when it has none. A row that cannot be opened counts as none. */
  async find(workspaceId: string, provider: KeyProvider): Promise<string | null> {
    const row = await this.db.providerKey.findFirst({
      where: { workspaceId, provider },
      omit: { sealed: false },
    });
    if (!row) return null;
    try {
      return openSecret(row.sealed, this.secretKey, keyContext(workspaceId, provider));
    } catch {
      return null;
    }
  }

  /** The workspace's key, or a typed refusal naming the key and where to add it. */
  async require(workspaceId: string, provider: KeyProvider): Promise<string> {
    const apiKey = await this.find(workspaceId, provider);
    if (!apiKey) throw new AppError(KEY_MISSING_CODE[provider]);
    return apiKey;
  }

  /** Whether the workspace has a usable key, without opening it for anything but the check. */
  async has(workspaceId: string, provider: KeyProvider): Promise<boolean> {
    return (await this.find(workspaceId, provider)) !== null;
  }
}
