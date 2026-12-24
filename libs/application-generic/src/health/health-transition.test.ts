import { describe, expect, it } from 'vitest';
import { healthAdvice, healthChangeWords, healthEventFor, healthKey } from './health-transition.js';

describe('healthEventFor', () => {
  it('is nothing when the standing is the same', () => {
    expect(healthEventFor('throttled:slow', { band: 'throttled', state: 'slow' })).toBeNull();
  });

  it('names every change by what the customer sees: paused, slowed, or recovered', () => {
    expect(healthEventFor(undefined, { band: 'healthy', state: 'normal' })).toBeNull();
    expect(healthEventFor(undefined, { band: 'throttled', state: 'slow' })).toBe('slowed');
    expect(healthEventFor('healthy:normal', { band: 'throttled', state: 'slow' })).toBe('slowed');
    expect(healthEventFor('throttled:slow', { band: 'quarantined', state: 'paused' })).toBe('paused');
    expect(healthEventFor('healthy:normal', { band: 'healthy', state: 'paused' })).toBe('paused');
    expect(healthEventFor('quarantined:paused', { band: 'throttled', state: 'slow' })).toBe('slowed');
    expect(healthEventFor('throttled:slow', { band: 'healthy', state: 'normal' })).toBe('recovered');
  });

  it('keys a standing by band and state', () => {
    expect(healthKey({ band: 'blocked', state: 'paused' })).toBe('blocked:paused');
  });
});

describe('healthChangeWords', () => {
  it('says what is happening and why, in plain words', () => {
    expect(healthChangeWords({ band: 'quarantined', state: 'paused' }, 'bounces_high')).toBe(
      'Sending from this inbox is now paused for 7 days because too many of the emails it sent have bounced.'
    );
    expect(healthChangeWords({ band: 'healthy', state: 'paused' }, 'dns_broken')).toMatch(
      /^Sending from this inbox is now paused because/
    );
    expect(healthChangeWords({ band: 'healthy', state: 'normal' })).toBe(
      'Sending from this inbox is now running normally.'
    );
  });
});

describe('healthAdvice', () => {
  it("gives the reason's advice, and sends the owner to check blocklists by hand when bounces named reputation", () => {
    expect(healthAdvice('dns_broken')).toMatch(/^Fix the records on the Domains page/);
    expect(healthAdvice('blocklisted')).toBeUndefined();
    const both = healthAdvice('bounces_high', true);
    expect(both).toMatch(/^Check the addresses this inbox has been sending to\./);
    expect(both).toMatch(/mxtoolbox\.com.+spamhaus\.org/);
    expect(healthAdvice('blocklisted', true)).toMatch(/^Some of its recent bounces/);
    expect(healthAdvice(undefined, false)).toBeUndefined();
  });
});
