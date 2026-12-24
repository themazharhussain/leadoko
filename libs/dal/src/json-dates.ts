// jsonb has no date type, so a Date inside a json column is written as an ISO string (JSON.stringify does that).
// Every read turns those strings back into Date objects, so code reads `mailbox.warmup.readyAt` as a Date, exactly
// as the json types (json-types.ts) say. Only the json columns listed here are walked; text columns never change.

// The jsonb columns of each model. json-dates.test.ts checks this list against schema.prisma.
export const JSON_FIELDS: Record<string, readonly string[]> = {
  Workspace: ['providerSplit', 'pause'],
  AuditEntry: ['details'],
  Domain: ['dns'],
  Mailbox: ['signature', 'server', 'warmup', 'inboxRate7dByProvider', 'health', 'seedProfile', 'sync', 'customerPause'],
  MailboxImport: ['rows'],
  WarmupConversation: ['turns', 'review'],
  WarmupLibraryBatch: ['reasons'],
  MailboxDay: ['byProvider'],
  OutboundEmailRecord: ['message'],
  InboundMessage: ['seedPlan', 'seedActions'],
  Campaign: ['steps', 'sendWindow'],
  Template: ['emails'],
  Brief: ['plan'],
  Slice: ['filters'],
  RunLog: ['skipped'],
  BillingAccount: ['card', 'nextPlan', 'requestedBy'],
  Company: ['website'],
  Person: ['verify'],
};

// What JSON.stringify makes of a Date, and nothing a person would type by hand.
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

/** Turns ISO date strings inside the model's json columns back into Dates, in place, for one row or many. */
export function reviveJsonDates<T>(model: string | undefined, result: T): T {
  const fields = model ? JSON_FIELDS[model] : undefined;
  if (!fields || !result || typeof result !== 'object') return result;
  const rows = Array.isArray(result) ? result : [result];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    for (const field of fields) {
      if (field in record) record[field] = revive(record[field]);
    }
  }
  return result;
}

function revive(value: unknown): unknown {
  if (typeof value === 'string') return ISO_DATE.test(value) ? new Date(value) : value;
  if (Array.isArray(value)) return value.map(revive);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const object = value as Record<string, unknown>;
    for (const key of Object.keys(object)) object[key] = revive(object[key]);
  }
  return value;
}
