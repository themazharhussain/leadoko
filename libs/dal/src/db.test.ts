import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db, isUniqueViolation, jsonText, mergeJson, Prisma } from './db.js';
import { idTime, newId } from './ids.js';
import { acrossWorkspaces } from './tenancy.js';

// Runs against a real, migrated Postgres when DAL_TEST_DATABASE_URL names one; skipped otherwise.
const url = process.env.DAL_TEST_DATABASE_URL;

describe.skipIf(!url)('createDb against Postgres', () => {
  let db: Db;
  const workspaceId = newId();

  beforeAll(() => {
    db = createDb({ url: url ?? '', poolSize: 2 });
  });
  afterAll(async () => {
    await acrossWorkspaces('test: clean up', () =>
      db.mailbox.deleteMany({ where: { address: { endsWith: '@dal.test' } } })
    );
    await db.$disconnect();
  });

  it('refuses a query on a workspace model that does not pin one workspace', async () => {
    await expect(db.mailbox.findMany({ where: { status: 'ready' } })).rejects.toThrow(/without workspaceId/);
    await expect(db.mailbox.findMany({ where: { workspaceId } })).resolves.toEqual([]);
    await expect(acrossWorkspaces('test: every mailbox', () => db.mailbox.count())).resolves.toBeTypeOf('number');
  });

  it('writes dates inside json as ISO strings and reads them back as Dates', async () => {
    const readyAt = new Date('2026-12-01T09:30:00.000Z');
    const created = await db.mailbox.create({
      data: {
        workspaceId,
        address: `${newId()}@dal.test`,
        kind: 'client',
        provider: 'imap',
        auth: 'password',
        secretSealed: 'sealed-value',
        warmup: { day: 3, target: 7, mode: 'normal', readyAt, plannedDay: '2026-12-01' },
      },
    });
    expect(created.warmup.readyAt).toBeInstanceOf(Date);
    expect(created.warmup.readyAt?.toISOString()).toBe(readyAt.toISOString());
    expect(created.warmup.plannedDay).toBe('2026-12-01');
    expect(idTime(created.id).getTime()).toBeLessThanOrEqual(Date.now());

    const found = await db.mailbox.findFirst({ where: { id: created.id, workspaceId } });
    expect(found?.warmup.readyAt).toBeInstanceOf(Date);
    expect(found && 'secretSealed' in found).toBe(false);

    const withSecret = await db.mailbox.findFirst({
      where: { id: created.id, workspaceId },
      omit: { secretSealed: false },
    });
    expect(withSecret?.secretSealed).toBe('sealed-value');

    const byPath = await db.mailbox.findMany({
      where: { workspaceId, warmup: { path: ['plannedDay'], equals: '2026-12-01' } },
    });
    expect(byPath.map((mailbox) => mailbox.id)).toEqual([created.id]);
  });

  it('merges keys into a json column atomically, and reports a unique key clash', async () => {
    const address = `${newId()}@dal.test`;
    const mailbox = await db.mailbox.create({
      data: { workspaceId, address, kind: 'client', provider: 'imap', auth: 'password' },
    });
    const where = Prisma.sql`"id" = ${mailbox.id}::uuid AND "workspaceId" = ${workspaceId}::uuid`;
    const startedAt = new Date('2026-12-02T08:00:00.000Z');
    const set = { plannedDay: '2026-12-02', startedAt };
    const notToday = Prisma.sql`${where} AND ${jsonText('warmup', 'plannedDay')} IS DISTINCT FROM '2026-12-02'`;

    expect(await mergeJson(db, { table: 'mailboxes', column: 'warmup', set, where: notToday })).toBe(1);
    expect(await mergeJson(db, { table: 'mailboxes', column: 'warmup', set, where: notToday })).toBe(0);
    await mergeJson(db, { table: 'mailboxes', column: 'warmup', unset: ['mode'], where });

    const found = await db.mailbox.findFirstOrThrow({ where: { id: mailbox.id, workspaceId } });
    expect(found.warmup).toEqual({ day: 0, target: 0, plannedDay: '2026-12-02', startedAt });

    const clash = db.mailbox.create({
      data: { workspaceId, address, kind: 'client', provider: 'imap', auth: 'password' },
    });
    await expect(clash).rejects.toSatisfy(isUniqueViolation);
  });

  it('tells a set json column from a cleared one', async () => {
    const paused = await db.workspace.create({
      data: { name: 'paused', createdBy: 'test', pause: { at: new Date(), by: 'a', reason: 'b' } },
    });
    const running = await db.workspace.create({ data: { name: 'running', createdBy: 'test' } });
    const ids = { in: [paused.id, running.id] };
    const isSet = await db.workspace.findMany({ where: { id: ids, NOT: { pause: { equals: Prisma.AnyNull } } } });
    expect(isSet.map((row) => row.id)).toEqual([paused.id]);

    await db.workspace.update({ where: { id: paused.id }, data: { pause: Prisma.DbNull } });
    const cleared = await db.workspace.findMany({ where: { id: ids, pause: { equals: Prisma.AnyNull } } });
    expect(cleared).toHaveLength(2);
    expect(cleared[0]?.pause).toBeNull();
    await db.workspace.deleteMany({ where: { id: ids } });
  });
});
