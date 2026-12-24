import { newId } from '@leadoko/dal/ids';
import { describe, expect, it } from 'vitest';
import { adminMailboxFilter, displayStatus } from './admin-inboxes.js';

describe('adminMailboxFilter', () => {
  it('lists every kind unless one is asked for', () => {
    expect(adminMailboxFilter({})).toEqual({});
    expect(adminMailboxFilter({ kind: 'all' })).toEqual({});
    expect(adminMailboxFilter({ kind: 'seed', status: 'paused' })).toEqual({ kind: 'seed', status: 'paused' });
  });

  it('searches the address as plain text, never as a pattern', () => {
    expect(adminMailboxFilter({ search: 'a.b' }).address).toEqual({ contains: 'a.b', mode: 'insensitive' });
  });

  it('turns "sending" into ready client inboxes among today\'s senders, whatever kind was asked for', () => {
    const id = newId();
    expect(adminMailboxFilter({ kind: 'seed', status: 'sending' }, [id])).toEqual({
      kind: 'client',
      status: 'ready',
      id: { in: [id] },
    });
    expect(adminMailboxFilter({ status: 'sending' })).toMatchObject({ id: { in: [] } });
  });
});

describe('displayStatus', () => {
  it('shows sending only for a ready client inbox that sent campaign mail today', () => {
    expect(displayStatus({ kind: 'client', status: 'ready' }, 3)).toBe('sending');
    expect(displayStatus({ kind: 'client', status: 'ready' }, 0)).toBe('ready');
    expect(displayStatus({ kind: 'client', status: 'warming' }, 3)).toBe('warming');
    expect(displayStatus({ kind: 'seed', status: 'ready' }, 3)).toBe('ready');
  });
});
