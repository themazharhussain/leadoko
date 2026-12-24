import { describe, expect, it } from 'vitest';
import { findTrashFolder } from './placement.js';

describe('findTrashFolder', () => {
  it('prefers the folder the server marks as \\Trash', () => {
    expect(findTrashFolder([{ path: 'Bin' }, { path: 'Papierkorb', specialUse: '\\Trash' }])).toBe('Papierkorb');
  });

  it('falls back to a well-known name, also when nested under INBOX', () => {
    expect(findTrashFolder([{ path: 'INBOX' }, { path: 'Deleted Items' }])).toBe('Deleted Items');
    expect(findTrashFolder([{ path: 'INBOX' }, { path: 'INBOX.Trash' }])).toBe('INBOX.Trash');
  });

  it('finds nothing on a server with no bin, so nothing is deleted for good', () => {
    expect(findTrashFolder([{ path: 'INBOX' }, { path: 'Archive' }])).toBeUndefined();
  });
});
