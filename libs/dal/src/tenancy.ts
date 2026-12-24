import { AsyncLocalStorage } from 'node:async_hooks';

export const WORKSPACE_KEY = 'workspaceId';

// Every model that belongs to a customer. Shared models (workspaces themselves, the warm-up library, contact locks,
// companies, people, the usage ledger, Stripe events and Better Auth's tables) are not here.
export const WORKSPACE_SCOPED_MODELS = new Set([
  'Member',
  'WorkspaceInvite',
  'AuditEntry',
  'SupportSession',
  'Domain',
  'Mailbox',
  'MailboxGrant',
  'MailboxImport',
  'WarmupMessage',
  'MailboxDay',
  'HealthEvent',
  'OutboundEmailRecord',
  'MailboxError',
  'InboundMessage',
  'Campaign',
  'CampaignSend',
  'Lead',
  'Suppression',
  'SuppressionList',
  'Template',
  'Brief',
  'Slice',
  'WaitlistEntry',
  'Pick',
  'RunLog',
  'AllowanceAccount',
  'AllowanceEntry',
  'BillingAccount',
]);

// Operations that read or change existing rows: each needs a `where` pinning one workspace.
const FILTERED_OPERATIONS = new Set([
  'findFirst',
  'findFirstOrThrow',
  'findUnique',
  'findUniqueOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'upsert',
  'delete',
  'deleteMany',
]);

const crossWorkspaceReason = new AsyncLocalStorage<string>();

/**
 * Runs work that legitimately reads every workspace, such as the nightly health check.
 * The reason is required so every place that crosses workspaces is visible in a search for this function.
 */
export function acrossWorkspaces<T>(reason: string, work: () => PromiseLike<T>): Promise<T> {
  if (!reason.trim()) throw new Error('acrossWorkspaces needs a reason');
  // Awaited inside the scope on purpose: a Prisma query only runs when awaited, and awaiting it after this
  // function returned would run it outside the scope, where it is (correctly) refused.
  return crossWorkspaceReason.run(reason, async () => await work());
}

export function isAcrossWorkspaces(): boolean {
  return crossWorkspaceReason.getStore() !== undefined;
}

/** Throws unless the filter pins exactly one workspace. Deny by default: a missing or vague value is refused. */
export function assertWorkspaceFilter(where: Record<string, unknown> | undefined): void {
  if (isAcrossWorkspaces()) return;
  if (!pinsOneWorkspace(where?.[WORKSPACE_KEY])) {
    throw new Error(`Query without ${WORKSPACE_KEY}. Scope it, or wrap it in acrossWorkspaces(reason, ...)`);
  }
}

/** The check the database client runs before every query (db.ts). */
export function assertWorkspaceQuery(model: string | undefined, operation: string, args: unknown): void {
  if (!model || !WORKSPACE_SCOPED_MODELS.has(model)) return;
  if (FILTERED_OPERATIONS.has(operation)) {
    assertWorkspaceFilter((args as { where?: Record<string, unknown> } | undefined)?.where);
    return;
  }
  if (operation === 'create') assertWorkspaceData((args as { data?: unknown } | undefined)?.data);
  if (operation === 'createMany' || operation === 'createManyAndReturn') {
    const data = (args as { data?: unknown } | undefined)?.data;
    for (const row of Array.isArray(data) ? data : [data]) assertWorkspaceData(row);
  }
}

function assertWorkspaceData(data: unknown): void {
  const value = (data as Record<string, unknown> | undefined)?.[WORKSPACE_KEY];
  if (typeof value !== 'string' || !value) throw new Error(`A new row needs its ${WORKSPACE_KEY}`);
}

function pinsOneWorkspace(value: unknown): boolean {
  if (typeof value === 'string') return value.length > 0;
  if (!value || typeof value !== 'object') return false;
  const keys = Object.keys(value);
  const equals = (value as { equals?: unknown }).equals;
  return keys.length === 1 && typeof equals === 'string' && equals.length > 0;
}
