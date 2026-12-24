import { describe, expect, it } from 'vitest';
import { contactName, contactState, emptyStateCounts, leadFilterFor, leadStatusesFor } from './contact-state.js';

describe('contactState', () => {
  it('maps every lead status to a state and back', () => {
    expect(contactState({ status: 'queued' })).toBe('waiting');
    expect(contactState({ status: 'active' })).toBe('emailed');
    expect(contactState({ status: 'finished' })).toBe('emailed');
    expect(leadStatusesFor('waiting')).toEqual(['queued']);
    expect(leadStatusesFor('emailed')).toEqual(['active', 'finished']);
    expect(leadStatusesFor('replied')).toEqual(['replied']);
  });

  it('is opened once a person opened it and nobody replied', () => {
    const opened = new Date();
    expect(contactState({ status: 'active', openedAt: opened })).toBe('opened');
    expect(contactState({ status: 'finished', openedAt: opened })).toBe('opened');
    expect(contactState({ status: 'replied', openedAt: opened })).toBe('replied');
    expect(leadFilterFor('opened')).toEqual({ status: { in: ['active', 'finished'] }, openedAt: { not: null } });
    expect(leadFilterFor('emailed')).toEqual({ status: { in: ['active', 'finished'] }, openedAt: null });
    expect(leadFilterFor('replied')).toEqual({ status: { in: ['replied'] } });
  });
});

describe('contactName', () => {
  it('joins the names it has and falls back to the address', () => {
    expect(contactName({ email: 'j@acme.com', firstName: 'Jane', lastName: 'Cooper' })).toBe('Jane Cooper');
    expect(contactName({ email: 'j@acme.com', firstName: 'Jane' })).toBe('Jane');
    expect(contactName({ email: 'j@acme.com' })).toBe('j@acme.com');
  });
});

describe('emptyStateCounts', () => {
  it('starts every state and "all" at zero', () => {
    expect(emptyStateCounts()).toEqual({
      waiting: 0,
      emailed: 0,
      opened: 0,
      replied: 0,
      bounced: 0,
      opted_out: 0,
      all: 0,
    });
  });
});
