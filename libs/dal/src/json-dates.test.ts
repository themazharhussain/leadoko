import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { JSON_FIELDS, reviveJsonDates } from './json-dates.js';

describe('reviveJsonDates', () => {
  it('turns ISO strings inside json columns back into Dates, and leaves the rest', () => {
    const row = {
      day: '2026-12-01T09:30:00.000Z',
      warmup: {
        day: 3,
        readyAt: '2026-12-01T09:30:00.000Z',
        plannedDay: '2026-12-01',
        test: { startedAt: '2026-11-01T00:00:00Z' },
      },
    };
    reviveJsonDates('Mailbox', [row]);
    expect(row.day).toBe('2026-12-01T09:30:00.000Z');
    expect(row.warmup.readyAt).toBeInstanceOf(Date);
    expect(row.warmup.test.startedAt).toBeInstanceOf(Date);
    expect(row.warmup.plannedDay).toBe('2026-12-01');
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
