import { newId } from '@leadoko/dal/ids';
import { describe, expect, it } from 'vitest';
import { adminMailboxFilter, displayStatus } from './admin-inboxes.js';

describe('adminMailboxFilter', () => {
  it('lists every inbox unless a status is asked for', () => {
    expect(adminMailboxFilter({})).toEqual({});
    expect(adminMailboxFilter({ status: 'paused' })).toEqual({ status: 'paused' });
  });

  it('searches the address as plain text, never as a pattern', () => {
    expect(adminMailboxFilter({ search: 'a.b' }).address).toEqual({ contains: 'a.b', mode: 'insensitive' });
  });

  it('turns "sending" into ready inboxes among today\'s senders', () => {
    const id = newId();
    expect(adminMailboxFilter({ status: 'sending' }, [id])).toEqual({ status: 'ready', id: { in: [id] } });
    expect(adminMailboxFilter({ status: 'sending' })).toMatchObject({ id: { in: [] } });
  });
});

describe('displayStatus', () => {
  it('shows sending only for a ready inbox that sent campaign mail today', () => {
    expect(displayStatus({ status: 'ready' }, 3)).toBe('sending');
    expect(displayStatus({ status: 'ready' }, 0)).toBe('ready');
    expect(displayStatus({ status: 'paused' }, 3)).toBe('paused');
  });
});
