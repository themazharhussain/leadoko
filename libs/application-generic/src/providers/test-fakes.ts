import type { Db } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import type { UsageRecord } from '../usage/usage.service.js';

// Small fakes shared by the provider client tests: a scripted fetch, a gate that only counts, a ledger that
// remembers, and in-memory company and person tables shaped like the Prisma calls the clients make.

export function scriptedFetch(replies: (Response | Error)[]) {
  const requests: { url: string; init: RequestInit }[] = [];
  const fetcher = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    requests.push({ url: String(url), init: init ?? {} });
    const reply = replies.shift();
    if (!reply) throw new Error(`Unexpected request to ${String(url)}`);
    if (reply instanceof Error) throw reply;
    return reply;
  };
  return { fetch: fetcher as typeof fetch, requests };
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export function fakeGate(off = false) {
  const opened: string[] = [];
  return {
    opened,
    paidCallsOff: off,
    open: async (provider: string) => {
      if (off) throw Object.assign(new Error('off'), { code: 'PAID_CALLS_OFF' });
      opened.push(provider);
    },
  };
}

export function fakeUsage() {
  const rows: UsageRecord[] = [];
  return {
    rows,
    record: async (row: UsageRecord) => void rows.push({ ...row, cached: row.cached ?? false }),
    spendSince: async () => ({ hunter: 0, millionverifier: 0, claude: 0 }),
  };
}

type Row = Record<string, unknown> & { id: string };

/**
 * Enough of a Prisma table for the clients: one table keyed by a unique field, with the calls they make. A `where`
 * is a set of equal fields, which is all the clients use.
 */
function fakeTable(uniqueKey: string, seed: Record<string, unknown>[]) {
  const docs: Row[] = seed.map((doc) => ({ id: newId(), ...doc }));
  const matches = (doc: Row, where: Record<string, unknown>) =>
    Object.entries(where).every(([key, value]) => doc[key] === value);
  const row = (where: Record<string, unknown>) => docs.find((doc) => matches(doc, where));
  return {
    docs,
    findUnique: async ({ where }: { where: Record<string, unknown> }) => row(where) ?? null,
    findFirst: async ({ where }: { where: Record<string, unknown> }) => row(where) ?? null,
    findMany: async ({ where }: { where: Record<string, unknown> }) => docs.filter((doc) => matches(doc, where)),
    upsert: async ({
      where,
      create,
      update,
    }: {
      where: Record<string, unknown>;
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    }) => {
      let doc = row(where);
      if (doc) Object.assign(doc, update);
      else {
        doc = { id: newId(), [uniqueKey]: where[uniqueKey], ...create };
        docs.push(doc);
      }
      return doc;
    },
    update: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      const doc = row(where);
      if (!doc) throw new Error('Record to update not found');
      Object.assign(doc, data);
      return doc;
    },
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      const doc = row(where);
      if (doc) Object.assign(doc, data);
      return { count: doc ? 1 : 0 };
    },
  };
}

/** The shared company and person tables, as a fake `db`. */
export function fakeDb(options: { companies?: Record<string, unknown>[]; people?: Record<string, unknown>[] } = {}) {
  const company = fakeTable('domain', options.companies ?? []);
  const person = fakeTable('email', options.people ?? []);
  return { db: { company, person } as unknown as Db, companies: company, people: person };
}
