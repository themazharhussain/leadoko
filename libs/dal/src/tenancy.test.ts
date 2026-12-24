import { describe, expect, it } from 'vitest';
import { newId } from './ids.js';
import { acrossWorkspaces, assertWorkspaceFilter, assertWorkspaceQuery } from './tenancy.js';

const workspaceId = newId();

describe('assertWorkspaceFilter', () => {
  it('accepts a filter pinned to one workspace', () => {
    expect(() => assertWorkspaceFilter({ workspaceId, status: 'ready' })).not.toThrow();
    expect(() => assertWorkspaceFilter({ workspaceId: { equals: workspaceId } })).not.toThrow();
  });

  it('refuses a filter with no workspace', () => {
    expect(() => assertWorkspaceFilter({ status: 'ready' })).toThrow(/without workspaceId/);
    expect(() => assertWorkspaceFilter(undefined)).toThrow(/without workspaceId/);
  });

  it('refuses a filter that matches many workspaces', () => {
    expect(() => assertWorkspaceFilter({ workspaceId: { not: workspaceId } })).toThrow();
    expect(() => assertWorkspaceFilter({ workspaceId: { in: [workspaceId] } })).toThrow();
    expect(() => assertWorkspaceFilter({ workspaceId: { equals: workspaceId, not: workspaceId } })).toThrow();
    expect(() => assertWorkspaceFilter({ workspaceId: null })).toThrow();
    expect(() => assertWorkspaceFilter({ workspaceId: '' })).toThrow();
  });

  it('allows any filter inside acrossWorkspaces', async () => {
    await acrossWorkspaces('test: nightly health over every mailbox', async () => {
      expect(() => assertWorkspaceFilter({ status: 'ready' })).not.toThrow();
    });
  });

  it('covers a lazy query that only runs when awaited, like a Prisma query', async () => {
    const checked = (where: Record<string, unknown>) => {
      assertWorkspaceFilter(where);
      return 'ran';
    };
    const lazyQuery = {
      // biome-ignore lint/suspicious/noThenProperty: the test needs a thenable, which is what a Prisma query is.
      then: (resolve: (value: string) => void) => resolve(checked({ status: 'ready' })),
    } as unknown as PromiseLike<string>;

    await expect(acrossWorkspaces('test: lazy query', () => lazyQuery)).resolves.toBe('ran');
  });

  it('does not leak the exception outside acrossWorkspaces', async () => {
    await acrossWorkspaces('test', async () => {});

    expect(() => assertWorkspaceFilter({ status: 'ready' })).toThrow();
  });

  it('needs a reason to cross workspaces', () => {
    expect(() => acrossWorkspaces('  ', async () => {})).toThrow('needs a reason');
  });
});

describe('assertWorkspaceQuery', () => {
  it('checks reads and writes on workspace models only', () => {
    expect(() => assertWorkspaceQuery('Lead', 'findMany', { where: {} })).toThrow();
    expect(() => assertWorkspaceQuery('Lead', 'updateMany', { where: { workspaceId }, data: {} })).not.toThrow();
    expect(() => assertWorkspaceQuery('Company', 'findMany', { where: {} })).not.toThrow();
    expect(() => assertWorkspaceQuery('Workspace', 'findMany', {})).not.toThrow();
  });

  it('needs a workspace on every new row', () => {
    expect(() => assertWorkspaceQuery('Lead', 'create', { data: { email: 'a@b.c' } })).toThrow(/needs its/);
    expect(() => assertWorkspaceQuery('Lead', 'createMany', { data: [{ workspaceId }, {}] })).toThrow(/needs its/);
    expect(() => assertWorkspaceQuery('Lead', 'create', { data: { workspaceId } })).not.toThrow();
  });
});
