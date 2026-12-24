import { newId } from '@leadoko/dal/ids';
import { describe, expect, it } from 'vitest';
import {
  containsText,
  encodeCursor,
  pageQuery,
  pageQuerySchema,
  searchParam,
  startsWithText,
  toPage,
} from './paging.js';

const ids = Array.from({ length: 4 }, (_, index) => newId(Date.UTC(2026, 0, 1 + index))).reverse();
const rows = ids.map((id, index) => ({ id, n: index }));

describe('pageQuerySchema', () => {
  it('defaults to 25 and accepts 1 to 100 from a query string', () => {
    expect(pageQuerySchema.parse({})).toEqual({ limit: 25 });
    expect(pageQuerySchema.parse({ limit: '100' }).limit).toBe(100);
    for (const limit of ['0', '101', '2.5', 'ten']) expect(pageQuerySchema.safeParse({ limit }).success).toBe(false);
  });

  it('treats a blank search as no search', () => {
    expect(searchParam.parse('  ')).toBeUndefined();
    expect(searchParam.parse(' acme ')).toBe('acme');
  });
});

describe('pageQuery and toPage', () => {
  it('asks for one extra record and sorts newest first', () => {
    expect(pageQuery({ limit: 2 })).toEqual({ where: {}, orderBy: { id: 'desc' }, take: 3 });
  });

  it('gives a cursor only when another page follows, and the cursor continues after the last item', () => {
    const first = toPage(rows.slice(0, 3), { limit: 2 }, (row) => row.n);
    expect(first.items).toEqual([0, 1]);
    expect(first.nextCursor).toBe(encodeCursor(ids[1] ?? ''));

    const next = pageQuery({ limit: 2, cursor: first.nextCursor ?? '' });
    expect(next.where.id?.lt).toBe(ids[1]);

    expect(toPage(rows.slice(2), { limit: 2 }, (row) => row.n)).toEqual({ items: [2, 3], nextCursor: null });
    expect(toPage([], { limit: 2 }, (row) => row)).toEqual({ items: [], nextCursor: null });
  });

  it('refuses a cursor we did not mint with a typed code', () => {
    for (const cursor of ['nope', 'AAAA', `${encodeCursor(newId())}x`, '!!!!']) {
      expect(() => pageQuery({ limit: 2, cursor }), cursor).toThrow(
        expect.objectContaining({ code: 'INVALID_CURSOR' })
      );
    }
  });
});

describe('search filters', () => {
  it('match text literally and ignore case for contains', () => {
    expect(containsText('a.c')).toEqual({ contains: 'a.c', mode: 'insensitive' });
    expect(startsWithText('support.')).toEqual({ startsWith: 'support.' });
  });
});
