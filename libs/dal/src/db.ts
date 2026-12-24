import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';
import { reviveJsonDates } from './json-dates.js';
import { assertWorkspaceQuery } from './tenancy.js';
import './json-types.js';

export type DbOptions = {
  url: string;
  // Connections in this process's pool. Many small engines share one database, so keep it small.
  poolSize?: number;
};

/**
 * The one way the apps reach the database. Every query passes the tenancy guard (tenancy.ts) and comes back with
 * the dates inside json columns as Date objects (json-dates.ts). A mailbox's sealed secret is never selected unless
 * the query asks for it with `omit: { secretSealed: false }`; a provider key's `sealed` text works the same way.
 */
export function createDb({ url, poolSize = 10 }: DbOptions) {
  const adapter = new PrismaPg({ connectionString: url, max: poolSize, connectionTimeoutMillis: 10_000 });
  const client = new PrismaClient({
    adapter,
    omit: { mailbox: { secretSealed: true }, providerKey: { sealed: true } },
  });
  return client.$extends({
    name: 'leadoko',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          assertWorkspaceQuery(model, operation, args);
          return reviveJsonDates(model, await query(args));
        },
      },
    },
  });
}

export type Db = ReturnType<typeof createDb>;

export { isNotFound, isUniqueViolation } from './errors.js';
export * from './generated/prisma/client.js';
export { jsonMerged, jsonText, mergeJson } from './json-merge.js';

/** The Nest injection token for the database client (application-generic db/db.module.ts). */
export const DB = 'LEADOKO_DB';
