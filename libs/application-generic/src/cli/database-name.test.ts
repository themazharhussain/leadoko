import { describe, expect, it } from 'vitest';
import { databaseName } from './database-name.js';

describe('databaseName', () => {
  it('names the database and host, never the password', () => {
    expect(databaseName('postgresql://app:secret@db.internal:5432/leadoko_dev?sslmode=require')).toBe(
      'leadoko_dev on db.internal'
    );
    expect(databaseName('nonsense')).toBe('(unreadable DATABASE_URL)');
  });
});
