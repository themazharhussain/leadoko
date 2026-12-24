import { DB, type Db, isUniqueViolation } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { isOverLimit } from '../auth/link-rate-limit.js';
import { AppError } from '../errors/error-codes.js';
import { VALKEY } from '../queues/valkey.module.js';
import { AuditService } from '../workspaces/audit.service.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { ProviderKeyCheck } from './provider-key-check.js';
import { ProviderKeyStore } from './provider-key-store.js';
import { emptyView, KEY_PROVIDERS, type KeyProvider, lastFour, type ProviderKeyView } from './provider-keys.js';

// Saving a key checks it with the provider, so this route can be used to guess keys. Per workspace, not per person.
const SAVES_PER_WINDOW = 10;
const SAVE_WINDOW_SECONDS = 10 * 60;

type Actor = { userId: string; requestId?: string };

/** What owners and admins see and do with their workspace's provider keys. The key itself never leaves the store. */
@Injectable()
export class ProviderKeysService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(VALKEY) private readonly valkey: Redis,
    private readonly store: ProviderKeyStore,
    private readonly check: ProviderKeyCheck,
    private readonly audit: AuditService
  ) {}

  async list(workspace: ActiveWorkspace): Promise<{ items: ProviderKeyView[]; canManage: boolean }> {
    const rows = await this.db.providerKey.findMany({ where: { workspaceId: workspace.id } });
    const views = new Map<string, ProviderKeyView>();
    const names = await this.namesOf(rows.map((row) => row.setBy));
    for (const row of rows) {
      views.set(row.provider, {
        provider: row.provider as KeyProvider,
        isSet: true,
        last4: row.last4,
        setBy: names.get(row.setBy) ?? null,
        setAt: row.updatedAt.toISOString(),
      });
    }
    return {
      items: KEY_PROVIDERS.map((provider) => views.get(provider) ?? emptyView(provider)),
      canManage: workspace.role === 'owner' || workspace.role === 'admin',
    };
  }

  async set(workspace: ActiveWorkspace, provider: KeyProvider, apiKey: string, actor: Actor): Promise<ProviderKeyView> {
    this.requireManager(workspace);
    await this.refuseOverLimit(workspace.id);
    await this.check.verify(provider, apiKey);

    const sealed = this.store.seal(workspace.id, provider, apiKey);
    const existed = await this.db.providerKey.findFirst({ where: { workspaceId: workspace.id, provider } });
    const data = { sealed, last4: lastFour(apiKey), setBy: actor.userId };
    try {
      await this.db.providerKey.upsert({
        where: { workspaceId_provider: { workspaceId: workspace.id, provider }, workspaceId: workspace.id },
        create: { workspaceId: workspace.id, provider, ...data },
        update: data,
      });
    } catch (error) {
      // Two saves at once: the other one made the row, so this one replaces it.
      if (!isUniqueViolation(error)) throw error;
      await this.db.providerKey.updateMany({ where: { workspaceId: workspace.id, provider }, data });
    }
    await this.recordAudit(workspace.id, existed ? 'provider_key.replaced' : 'provider_key.added', provider, actor);
    return this.view(workspace, provider);
  }

  async remove(workspace: ActiveWorkspace, provider: KeyProvider, actor: Actor): Promise<ProviderKeyView> {
    this.requireManager(workspace);
    const removed = await this.db.providerKey.deleteMany({ where: { workspaceId: workspace.id, provider } });
    if (removed.count) await this.recordAudit(workspace.id, 'provider_key.removed', provider, actor);
    return emptyView(provider);
  }

  private async view(workspace: ActiveWorkspace, provider: KeyProvider): Promise<ProviderKeyView> {
    const { items } = await this.list(workspace);
    return items.find((item) => item.provider === provider) ?? emptyView(provider);
  }

  private requireManager(workspace: ActiveWorkspace): void {
    if (workspace.role !== 'owner' && workspace.role !== 'admin') throw new AppError('FORBIDDEN');
  }

  private async refuseOverLimit(workspaceId: string): Promise<void> {
    if (await isOverLimit(this.valkey, `provider-key-save:${workspaceId}`, SAVES_PER_WINDOW, SAVE_WINDOW_SECONDS)) {
      throw new AppError('RATE_LIMITED');
    }
  }

  // Which key and who, never the value.
  private recordAudit(workspaceId: string, action: string, provider: KeyProvider, actor: Actor): Promise<void> {
    return this.audit.record({
      workspaceId,
      userId: actor.userId,
      action,
      targetId: provider,
      details: { provider },
      ...(actor.requestId ? { requestId: actor.requestId } : {}),
    });
  }

  private async namesOf(userIds: string[]): Promise<Map<string, string>> {
    if (userIds.length === 0) return new Map();
    const users = await this.db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
    return new Map(users.map((user) => [user.id, user.name]));
  }
}
