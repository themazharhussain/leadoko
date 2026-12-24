import { describe, expect, it } from 'vitest';
import { campaignSenders, sendFromOf } from './send-from.js';

describe('send from', () => {
  it('reads a missing or unknown value as chosen, so older campaigns keep their inboxes', () => {
    expect(sendFromOf({})).toBe('chosen');
    expect(sendFromOf({ sendFrom: null })).toBe('chosen');
    expect(sendFromOf({ sendFrom: 'everyone' })).toBe('chosen');
    expect(sendFromOf({ sendFrom: 'all' })).toBe('all');
  });

  it('sends from every ready inbox with all, and only the chosen ones otherwise', () => {
    expect(campaignSenders({ sendFrom: 'all', mailboxIds: ['a'] }, ['b', 'c'])).toEqual(['b', 'c']);
    expect(campaignSenders({ sendFrom: 'chosen', mailboxIds: ['a'] }, ['b', 'c'])).toEqual(['a']);
    expect(campaignSenders({ mailboxIds: [] }, ['b'])).toEqual([]);
  });
});
