import { describe, expect, it } from 'vitest';
import { bounceSuppresses, companyHasRoom, stopFor } from './lead-rules.js';

describe('stop rules', () => {
  it('stops on a reply or a bounce, not on an automatic reply', () => {
    expect(stopFor('reply')).toEqual({ status: 'replied', reason: 'replied' });
    expect(stopFor('bounce')).toEqual({ status: 'bounced', reason: 'bounced' });
    expect(stopFor('auto_reply')).toBeNull();
    expect(stopFor('warmup_received')).toBeNull();
  });

  it('only a dead address goes on the do-not-email list', () => {
    expect(bounceSuppresses('recipient_invalid')).toBe(true);
    expect(bounceSuppresses('mailbox_full')).toBe(false);
    expect(bounceSuppresses(undefined)).toBe(false);
  });
});

describe('company room', () => {
  it('one new person per company per day, three per campaign', () => {
    expect(companyHasRoom({ startedToday: 0, inCampaign: 2 })).toBe(true);
    expect(companyHasRoom({ startedToday: 1, inCampaign: 0 })).toBe(false);
    expect(companyHasRoom({ startedToday: 0, inCampaign: 3 })).toBe(false);
  });
});
