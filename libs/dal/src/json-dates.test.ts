import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { JSON_FIELDS, reviveJsonDates } from './json-dates.js';

describe('reviveJsonDates', () => {
  it('turns ISO strings inside json columns back into Dates, and leaves the rest', () => {
    const row = {
      day: '2026-12-01T09:30:00.000Z',
      sync: {
        gmailHistoryId: '100',
        lastSyncedAt: '2026-12-01T09:30:00.000Z',
        imapInbox: { path: 'INBOX', uidValidity: '2026-12-01', uidNext: 3 },
      },
      health: { checkedAt: '2026-11-01T00:00:00Z' },
    };
    reviveJsonDates('Mailbox', [row]);
    expect(row.day).toBe('2026-12-01T09:30:00.000Z');
    expect(row.sync.lastSyncedAt).toBeInstanceOf(Date);
    expect(row.health.checkedAt).toBeInstanceOf(Date);
    expect(row.sync.imapInbox.uidValidity).toBe('2026-12-01');
  });

  it('lists exactly the json columns of schema.prisma', () => {
    const schema = readFileSync(new URL('../prisma/schema.prisma', import.meta.url), 'utf8');
    const fromSchema: Record<string, string[]> = {};
    for (const block of schema.matchAll(/model (\w+) \{([\s\S]*?)\n\}/g)) {
      const [, model = '', body = ''] = block;
      const fields = [...body.matchAll(/^\s+(\w+)\s+Json\??(\s|$)/gm)].map((match) => match[1] ?? '');
      if (fields.length) fromSchema[model] = fields;
    }
    expect(JSON_FIELDS).toEqual(fromSchema);
  });
});
